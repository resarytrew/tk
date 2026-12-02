import type {
  CoDesignEntityRef,
  CoDesignPhase,
  LessonDraft,
  LessonPatchProposal,
  LessonVersionSnapshot,
  LessonVersionSnapshotPayload,
} from '../types/lesson';
import {
  reconcileJournalAfterRollback,
  recordCoDesignDecision,
} from './coDesignJournal';
import {
  CURRENT_LESSON_SCHEMA_VERSION,
  restoreAndMigrateSnapshot,
} from './lessonMigration';
import { synchronizeDerivedFields } from './lessonMutations';

export interface ApplyPatchResult {
  ok: boolean;
  draft: LessonDraft;
  appliedPaths: string[];
  blockedLockedPaths: string[];
  conflictReason?: string;
}

const MAX_VERSION_SNAPSHOTS = 15;

export function getFieldByPath(obj: unknown, fieldPath: string): unknown {
  const segments = fieldPath.split('.').filter(Boolean);
  let cursor: unknown = obj;
  for (const seg of segments) {
    if (!cursor || typeof cursor !== 'object') return undefined;
    cursor = (cursor as Record<string, unknown>)[seg];
  }
  return cursor;
}

function setFieldByPathImmutable<T extends Record<string, unknown>>(
  obj: T,
  fieldPath: string,
  value: unknown
): T {
  const segments = fieldPath.split('.').filter(Boolean);
  if (segments.length === 0) return obj;

  const cloneNode = (node: unknown, depth: number): unknown => {
    const key = segments[depth];
    const base =
      node && typeof node === 'object' && !Array.isArray(node)
        ? { ...(node as Record<string, unknown>) }
        : {};
    if (depth === segments.length - 1) {
      base[key] = value;
      return base;
    }
    base[key] = cloneNode(base[key], depth + 1);
    return base;
  };

  return cloneNode(obj, 0) as T;
}

export function isFieldLocked(draft: LessonDraft, fieldPath: string): boolean {
  const locked = draft.lockedFields ?? [];
  if (locked.length === 0) return false;
  return locked.some(
    (lock) =>
      lock === fieldPath ||
      fieldPath.startsWith(`${lock}.`) ||
      lock.startsWith(`${fieldPath}.`)
  );
}

export function toggleFieldLock(draft: LessonDraft, fieldPath: string): LessonDraft {
  const existing = new Set(draft.lockedFields ?? []);
  if (existing.has(fieldPath)) {
    existing.delete(fieldPath);
  } else {
    existing.add(fieldPath);
  }
  return {
    ...draft,
    lockedFields: Array.from(existing),
    revisionId: (draft.revisionId ?? 1) + 1,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Captures the COMPLETE normalized lesson model (excluding recursive versionHistory)
 * including the full entity graph, adaptive branches, WorksheetTask <-> LearningActivity links,
 * canonical sources, CoDesignSession decision journal, locks, overrides, and schemaVersion.
 */
export function createLessonSnapshot(
  draft: LessonDraft,
  label: string
): LessonVersionSnapshot {
  const normalized = synchronizeDerivedFields(draft);
  const schemaVersion = normalized.schemaVersion ?? CURRENT_LESSON_SCHEMA_VERSION;

  const payload: LessonVersionSnapshotPayload = {
    schemaVersion,
    subject: normalized.subject,
    agent: structuredClone(normalized.agent),
    primaryTechnologyId: normalized.primaryTechnologyId,
    technologies: structuredClone(normalized.technologies ?? []),
    parameters: structuredClone(normalized.parameters),
    concept: structuredClone(normalized.concept),
    goals: structuredClone(normalized.goals),
    learningOutcomes: structuredClone(normalized.learningOutcomes ?? []),
    entryDiagnostic: normalized.entryDiagnostic
      ? structuredClone(normalized.entryDiagnostic)
      : null,
    learningEvidences: structuredClone(normalized.learningEvidences ?? []),
    formativeCheckpoints: structuredClone(normalized.formativeCheckpoints ?? []),
    learningActivities: structuredClone(normalized.learningActivities ?? []),
    adaptiveBranches: structuredClone(normalized.adaptiveBranches ?? []),
    classOrganization: normalized.classOrganization
      ? structuredClone(normalized.classOrganization)
      : undefined,
    sources: structuredClone(normalized.sources ?? []),
    subjectContent: structuredClone(normalized.subjectContent),
    selectedFindingIds: structuredClone(normalized.selectedFindingIds ?? []),
    methods: structuredClone(normalized.methods ?? []),
    stages: structuredClone(normalized.stages ?? []),
    materials: structuredClone(normalized.materials),
    presentation: structuredClone(normalized.presentation),
    fgosExtras: structuredClone(normalized.fgosExtras),
    aiAudit: normalized.aiAudit ? structuredClone(normalized.aiAudit) : null,
    expertReviews: normalized.expertReviews ? structuredClone(normalized.expertReviews) : {},
    syncMeta: normalized.syncMeta ? structuredClone(normalized.syncMeta) : {},
    lockedFields: structuredClone(normalized.lockedFields ?? []),
    authorOverrides: structuredClone(normalized.authorOverrides ?? []),
    rehearsal: normalized.rehearsal ? structuredClone(normalized.rehearsal) : null,
    reviewAnnotations: structuredClone(normalized.reviewAnnotations ?? []),
    coDesignSession: normalized.coDesignSession
      ? structuredClone(normalized.coDesignSession)
      : null,
    classroomProfileId: normalized.classroomProfileId,
    cycleId: normalized.cycleId,
  };

  return {
    id: `snap-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    schemaVersion,
    revisionId: normalized.revisionId ?? 1,
    label,
    createdAt: new Date().toISOString(),
    snapshot: payload,
  };
}

export function pushSnapshotToDraft(
  draft: LessonDraft,
  label: string
): LessonVersionSnapshot[] {
  const next = [createLessonSnapshot(draft, label), ...(draft.versionHistory ?? [])];
  return next.slice(0, MAX_VERSION_SNAPSHOTS);
}

/**
 * Domain-enforced patch application:
 * 1. Rejects patches targeting a different lessonId.
 * 2. Rejects stale patches whose baseRevisionId !== currentDraft.revisionId.
 * 3. Strictly blocks mutations to any fieldPath protected by draft.lockedFields (100% guarantee).
 * 4. Synchronizes canonical/derived fields via `synchronizeDerivedFields`.
 * 5. Saves a complete automatic rollback snapshot before mutating and increments revisionId.
 */
export function applyLessonPatch(
  currentDraft: LessonDraft,
  proposal: LessonPatchProposal,
  selectedFieldPaths?: string[],
  options?: {
    recordInJournal?: boolean;
    phase?: CoDesignPhase;
    entityRefs?: CoDesignEntityRef[];
  }
): ApplyPatchResult {
  const currentRev = currentDraft.revisionId ?? 1;

  if (proposal.targetLessonId !== currentDraft.id) {
    return {
      ok: false,
      draft: currentDraft,
      appliedPaths: [],
      blockedLockedPaths: [],
      conflictReason:
        'Патч предназначен для другой технологической карты и был отклонён защитой доменной модели.',
    };
  }

  if (proposal.baseRevisionId !== currentRev) {
    return {
      ok: false,
      draft: currentDraft,
      appliedPaths: [],
      blockedLockedPaths: [],
      conflictReason: `Карта была изменена после подготовки предложения (версия патча #${proposal.baseRevisionId}, текущая #${currentRev}). Пересчитайте предложение, чтобы не затереть ваши правки.`,
    };
  }

  const allowedSet = selectedFieldPaths ? new Set(selectedFieldPaths) : null;
  const candidateChanges = proposal.changes.filter((c) =>
    allowedSet ? allowedSet.has(c.fieldPath) : true
  );

  const appliedPaths: string[] = [];
  const blockedLockedPaths: string[] = [];

  let updated = currentDraft;
  const snapshots = pushSnapshotToDraft(
    currentDraft,
    `До патча: ${proposal.summary.slice(0, 60)}`
  );

  for (const change of candidateChanges) {
    if (isFieldLocked(currentDraft, change.fieldPath)) {
      blockedLockedPaths.push(change.fieldPath);
      continue;
    }
    updated = setFieldByPathImmutable(
      updated as unknown as Record<string, unknown>,
      change.fieldPath,
      change.after
    ) as unknown as LessonDraft;
    appliedPaths.push(change.fieldPath);
  }

  if (appliedPaths.length === 0) {
    return {
      ok: false,
      draft: currentDraft,
      appliedPaths: [],
      blockedLockedPaths,
      conflictReason:
        blockedLockedPaths.length > 0
          ? `Все выбранные поля защищены замком авторских правок (${blockedLockedPaths.join(', ')}).`
          : 'Нет изменений для применения.',
    };
  }

  let nextDraft: LessonDraft = synchronizeDerivedFields({
    ...updated,
    revisionId: currentRev + 1,
    updatedAt: new Date().toISOString(),
    versionHistory: snapshots,
  });

  if (options?.recordInJournal) {
    const recorded = recordCoDesignDecision(nextDraft, {
      phase: options.phase ?? 'apply',
      actor: 'joint',
      status: 'agreed',
      summary: proposal.summary,
      rationale: proposal.rationale,
      entityRefs: options.entityRefs ?? [{ type: 'lesson', id: currentDraft.id }],
      patchId: proposal.id,
      revisionBefore: currentRev,
      revisionAfter: currentRev + 1,
    });
    // Keep revisionId incremented exactly once for the patch transaction
    nextDraft = {
      ...recorded.draft,
      revisionId: currentRev + 1,
    };
  }

  return {
    ok: true,
    draft: nextDraft,
    appliedPaths,
    blockedLockedPaths,
  };
}

/**
 * Guarantees that even full AI block regenerations (goals, subjectContent, stages, materials)
 * NEVER overwrite author-locked fields and always leave derived fields synchronized.
 */
export function mergeGenerationRespectingLocks(
  currentDraft: LessonDraft,
  incomingChanges: { fieldPath: string; value: unknown }[],
  snapshotLabel: string
): { draft: LessonDraft; appliedPaths: string[]; blockedLockedPaths: string[] } {
  const currentRev = currentDraft.revisionId ?? 1;
  const snapshots = pushSnapshotToDraft(currentDraft, snapshotLabel);
  let updated = currentDraft;
  const appliedPaths: string[] = [];
  const blockedLockedPaths: string[] = [];

  for (const item of incomingChanges) {
    if (isFieldLocked(currentDraft, item.fieldPath)) {
      blockedLockedPaths.push(item.fieldPath);
      continue;
    }
    updated = setFieldByPathImmutable(
      updated as unknown as Record<string, unknown>,
      item.fieldPath,
      item.value
    ) as unknown as LessonDraft;
    appliedPaths.push(item.fieldPath);
  }

  return {
    draft: synchronizeDerivedFields({
      ...updated,
      revisionId: currentRev + 1,
      updatedAt: new Date().toISOString(),
      versionHistory: snapshots,
    }),
    appliedPaths,
    blockedLockedPaths,
  };
}

/**
 * Restores the COMPLETE normalized lesson model from a version snapshot,
 * automatically migrating older-schema snapshots through `lessonMigration.ts`
 * and keeping CoDesignSession & versionHistory intact.
 */
export function rollbackLessonToSnapshot(
  currentDraft: LessonDraft,
  snapshotId: string
): LessonDraft | null {
  const target = (currentDraft.versionHistory ?? []).find((s) => s.id === snapshotId);
  if (!target) return null;

  const preRollbackSnapshots = pushSnapshotToDraft(
    currentDraft,
    `До отката к версии #${target.revisionId}`
  );

  const restored = restoreAndMigrateSnapshot(
    currentDraft,
    target,
    preRollbackSnapshots
  );

  // If restoring a legacy snapshot that lacked coDesignSession, reconcile current journal cleanly
  if (!target.snapshot.coDesignSession && currentDraft.coDesignSession) {
    return {
      ...restored,
      coDesignSession: reconcileJournalAfterRollback(
        currentDraft.coDesignSession,
        target.revisionId
      ),
    };
  }

  return restored;
}
