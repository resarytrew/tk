import type {
  AdaptiveBranch,
  LearningActivity,
  LearningOutcome,
  LessonDraft,
  LessonStage,
  SourceRecord,
  WorksheetTask,
} from '../types/lesson';
import {
  ensureNormalizedOutcomes,
  ensureNormalizedSources,
  resolveBranchBaseActivityId,
} from './lessonGraph';

export interface MutationResult {
  ok: boolean;
  draft: LessonDraft;
  error?: string;
}

export interface DeleteActivityOptions {
  /** How to handle WorksheetTask.activityId referencing the deleted activity (default: 'unlink') */
  taskPolicy?: 'unlink' | 'rebind';
  /** Target LearningActivity.id when taskPolicy === 'rebind' */
  rebindToActivityId?: string;
  /** When true, removes AdaptiveBranch entries whose baseActivityId was the deleted activity and have no remaining branch targets */
  removeOrphanedBranches?: boolean;
}

function uniqueStrings(items: (string | undefined | null)[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const clean = typeof raw === 'string' ? raw.trim() : '';
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

function isPathLocked(draft: LessonDraft, fieldPath: string): boolean {
  const locked = draft.lockedFields ?? [];
  return locked.some(
    (lock) =>
      lock === fieldPath ||
      fieldPath.startsWith(`${lock}.`) ||
      lock.startsWith(`${fieldPath}.`)
  );
}

function bumpRevision(draft: LessonDraft): LessonDraft {
  return {
    ...draft,
    revisionId: (draft.revisionId ?? 1) + 1,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Single canonical synchronizer: derives legacy/view fields (`goals.*Results`,
 * `stages[].durationMinutes`, `stages[].linkedOutcomeIds`, `materials.sources`,
 * `worksheetTasks[].sourceRecord`) from the canonical normalized collections
 * (`learningOutcomes`, `learningActivities`, `sources`, `adaptiveBranches`),
 * while strictly respecting `lockedFields`.
 */
export function synchronizeDerivedFields(draft: LessonDraft): LessonDraft {
  // 1. Canonical LearningOutcomes -> derived LessonGoals arrays
  const canonicalOutcomes = ensureNormalizedOutcomes(draft);
  const derivedGoals = { ...draft.goals };

  if (canonicalOutcomes.length > 0) {
    const byCat = {
      subject: canonicalOutcomes.filter((o) => o.category === 'subject').map((o) => o.text),
      cognitive_uud: canonicalOutcomes
        .filter((o) => o.category === 'cognitive_uud')
        .map((o) => o.text),
      regulatory_uud: canonicalOutcomes
        .filter((o) => o.category === 'regulatory_uud')
        .map((o) => o.text),
      communicative_uud: canonicalOutcomes
        .filter((o) => o.category === 'communicative_uud')
        .map((o) => o.text),
      personal: canonicalOutcomes.filter((o) => o.category === 'personal').map((o) => o.text),
    };

    if (!isPathLocked(draft, 'goals.subjectResults')) {
      derivedGoals.subjectResults = byCat.subject;
    }
    if (!isPathLocked(draft, 'goals.cognitiveUud')) {
      derivedGoals.cognitiveUud = byCat.cognitive_uud;
    }
    if (!isPathLocked(draft, 'goals.regulatoryUud')) {
      derivedGoals.regulatoryUud = byCat.regulatory_uud;
    }
    if (!isPathLocked(draft, 'goals.communicativeUud')) {
      derivedGoals.communicativeUud = byCat.communicative_uud;
    }
    if (!isPathLocked(draft, 'goals.personalResults')) {
      derivedGoals.personalResults = byCat.personal;
    }
  }

  // 2. Canonical Sources -> derived materials.sources & worksheetTasks[].sourceRecord
  const canonicalSources = ensureNormalizedSources(draft);
  const sourcesById = new Map(canonicalSources.map((s) => [s.id, s]));

  // 3. Canonical LearningActivities -> derived stage durationMinutes & linkedOutcomeIds
  const activities = Array.isArray(draft.learningActivities) ? draft.learningActivities : [];
  const stages = (draft.stages ?? []).map((stage) => {
    const coreActs = activities.filter(
      (a) => a.stageId === stage.id && a.branchType === 'core'
    );
    if (coreActs.length === 0) return stage;

    const totalCoreMins = coreActs.reduce(
      (sum, a) => sum + Math.max(1, Number(a.minutes) || 1),
      0
    );
    const mergedOutcomeIds = uniqueStrings(coreActs.flatMap((a) => a.outcomeIds ?? []));

    return {
      ...stage,
      durationMinutes: isPathLocked(draft, `stages.${stage.id}.durationMinutes`)
        ? stage.durationMinutes
        : totalCoreMins,
      linkedOutcomeIds: mergedOutcomeIds,
    };
  });

  // 4. Sync WorksheetTasks with canonical sources (keep activityId untouched unless invalid handled explicitly)
  const syncedTasks: WorksheetTask[] = (draft.materials?.worksheetTasks ?? []).map((task) => {
    const resolvedSourceId = task.sourceId?.trim() || task.sourceRecord?.id?.trim() || null;
    const canonicalSource = resolvedSourceId ? sourcesById.get(resolvedSourceId) : undefined;
    if (canonicalSource) {
      return {
        ...task,
        sourceId: canonicalSource.id,
        sourceRecord: { ...canonicalSource },
        sourceMaterial: task.sourceMaterial?.trim()
          ? task.sourceMaterial
          : canonicalSource.excerpt,
      };
    }
    return {
      ...task,
      sourceId: task.sourceId ?? null,
    };
  });

  // 5. Normalize AdaptiveBranches canonical fields & legacy targetActivityId alias
  const syncedBranches: AdaptiveBranch[] = (draft.adaptiveBranches ?? []).map((b) => {
    const baseId = resolveBranchBaseActivityId(b);
    return {
      ...b,
      branchMode: b.branchMode ?? 'alternative',
      differentiationAxis: b.differentiationAxis ?? 'difficulty',
      baseActivityId: baseId,
      targetActivityId: baseId ?? undefined,
      alternativeActivityIds: uniqueStrings(
        Array.isArray(b.alternativeActivityIds) ? b.alternativeActivityIds : []
      ),
      parallelActivityIds: uniqueStrings(
        Array.isArray(b.parallelActivityIds) ? b.parallelActivityIds : []
      ),
      preservedOutcomeIds: uniqueStrings(
        Array.isArray(b.preservedOutcomeIds) ? b.preservedOutcomeIds : []
      ),
    };
  });

  return {
    ...draft,
    goals: derivedGoals,
    learningOutcomes: canonicalOutcomes,
    sources: canonicalSources,
    stages,
    adaptiveBranches: syncedBranches,
    materials: {
      ...draft.materials,
      sources: canonicalSources,
      worksheetTasks: syncedTasks,
    },
  };
}

// ============================================================================
// CANONICAL ENTITY MUTATIONS (Outcomes, Stages, Activities, Tasks, Sources, Branches)
// ============================================================================

export function upsertLearningOutcome(
  draft: LessonDraft,
  outcome: LearningOutcome
): LessonDraft {
  const existing = ensureNormalizedOutcomes(draft);
  const idx = existing.findIndex((o) => o.id === outcome.id);
  const next =
    idx >= 0
      ? existing.map((o, i) => (i === idx ? { ...outcome, text: outcome.text.trim() } : o))
      : [...existing, { ...outcome, text: outcome.text.trim() }];

  return bumpRevision(
    synchronizeDerivedFields({
      ...draft,
      learningOutcomes: next,
    })
  );
}

export function deleteLearningOutcome(draft: LessonDraft, outcomeId: string): LessonDraft {
  const nextOutcomes = ensureNormalizedOutcomes(draft).filter((o) => o.id !== outcomeId);
  const filterOid = (ids?: string[]) => (ids ?? []).filter((id) => id !== outcomeId);

  const nextDraft: LessonDraft = {
    ...draft,
    learningOutcomes: nextOutcomes,
    entryDiagnostic: draft.entryDiagnostic
      ? { ...draft.entryDiagnostic, outcomeIds: filterOid(draft.entryDiagnostic.outcomeIds) }
      : null,
    learningEvidences: (draft.learningEvidences ?? []).map((e) => ({
      ...e,
      outcomeIds: filterOid(e.outcomeIds),
    })),
    formativeCheckpoints: (draft.formativeCheckpoints ?? []).map((cp) => ({
      ...cp,
      outcomeIds: filterOid(cp.outcomeIds),
    })),
    learningActivities: (draft.learningActivities ?? []).map((a) => ({
      ...a,
      outcomeIds: filterOid(a.outcomeIds),
    })),
    adaptiveBranches: (draft.adaptiveBranches ?? []).map((b) => ({
      ...b,
      preservedOutcomeIds: filterOid(b.preservedOutcomeIds),
    })),
    stages: (draft.stages ?? []).map((s) => ({
      ...s,
      linkedOutcomeIds: filterOid(s.linkedOutcomeIds),
    })),
    materials: {
      ...draft.materials,
      criteria: (draft.materials?.criteria ?? []).map((c) => ({
        ...c,
        outcomeIds: filterOid(c.outcomeIds),
      })),
      worksheetTasks: (draft.materials?.worksheetTasks ?? []).map((t) => ({
        ...t,
        linkedOutcomeIds: filterOid(t.linkedOutcomeIds),
      })),
    },
  };

  return bumpRevision(synchronizeDerivedFields(nextDraft));
}

export function upsertStage(draft: LessonDraft, stage: LessonStage): LessonDraft {
  const existing = draft.stages ?? [];
  const idx = existing.findIndex((s) => s.id === stage.id);
  const nextStages =
    idx >= 0 ? existing.map((s, i) => (i === idx ? { ...stage } : s)) : [...existing, { ...stage }];

  return bumpRevision(
    synchronizeDerivedFields({
      ...draft,
      stages: nextStages,
    })
  );
}

/**
 * Renames a stage title ONLY — strictly preserving `stage.id` so every activity,
 * branch, checkpoint, advanced material, and CoDesignSession reference stays intact.
 */
export function renameStage(
  draft: LessonDraft,
  stageId: string,
  newTitle: string
): MutationResult {
  const exists = (draft.stages ?? []).some((s) => s.id === stageId);
  if (!exists) {
    return { ok: false, draft, error: `Этап с ID "${stageId}" не найден.` };
  }
  const cleanTitle = newTitle.trim();
  if (!cleanTitle) {
    return { ok: false, draft, error: 'Название этапа не может быть пустым.' };
  }

  const nextStages = (draft.stages ?? []).map((s) =>
    s.id === stageId ? { ...s, title: cleanTitle } : s
  );

  return {
    ok: true,
    draft: bumpRevision(
      synchronizeDerivedFields({
        ...draft,
        stages: nextStages,
      })
    ),
  };
}

export function deleteStage(
  draft: LessonDraft,
  stageId: string,
  options?: DeleteActivityOptions
): LessonDraft {
  const stageActivityIds = (draft.learningActivities ?? [])
    .filter((a) => a.stageId === stageId)
    .map((a) => a.id);

  let working = draft;
  for (const actId of stageActivityIds) {
    working = deleteLearningActivity(working, actId, options);
  }

  const nextDraft: LessonDraft = {
    ...working,
    stages: (working.stages ?? []).filter((s) => s.id !== stageId),
    formativeCheckpoints: (working.formativeCheckpoints ?? []).map((cp) =>
      cp.stageId === stageId ? { ...cp, stageId: undefined } : cp
    ),
    adaptiveBranches: (working.adaptiveBranches ?? []).map((b) =>
      b.targetStageId === stageId ? { ...b, targetStageId: undefined } : b
    ),
    materials: {
      ...working.materials,
      advancedMaterials: (working.materials?.advancedMaterials ?? []).map((m) =>
        m.targetStageId === stageId ? { ...m, targetStageId: null } : m
      ),
    },
  };

  return bumpRevision(synchronizeDerivedFields(nextDraft));
}

export function upsertLearningActivity(
  draft: LessonDraft,
  activity: LearningActivity
): MutationResult {
  const stageExists = (draft.stages ?? []).some((s) => s.id === activity.stageId);
  if (!stageExists) {
    return {
      ok: false,
      draft,
      error: `Невозможно сохранить активность "${activity.id}": этап "${activity.stageId}" не существует.`,
    };
  }

  const existing = draft.learningActivities ?? [];
  const idx = existing.findIndex((a) => a.id === activity.id);
  const normalized: LearningActivity = {
    ...activity,
    minutes: Math.max(1, Number(activity.minutes) || 1),
    outcomeIds: uniqueStrings(activity.outcomeIds ?? []),
    evidenceIds: uniqueStrings(activity.evidenceIds ?? []),
    criterionIds: uniqueStrings(activity.criterionIds ?? []),
    sourceIds: uniqueStrings(activity.sourceIds ?? []),
    resourceIds: uniqueStrings(activity.resourceIds ?? []),
  };

  const nextActivities =
    idx >= 0
      ? existing.map((a, i) => (i === idx ? normalized : a))
      : [...existing, normalized];

  return {
    ok: true,
    draft: bumpRevision(
      synchronizeDerivedFields({
        ...draft,
        learningActivities: nextActivities,
      })
    ),
  };
}

/**
 * Predictably deletes a LearningActivity and resolves all dependent references:
 * - WorksheetTask.activityId -> either rebound to `rebindToActivityId` (if valid) or set to `null`
 * - FormativeCheckpoint.activityId -> cleared
 * - AdvancedMaterialItem.targetActivityId -> set to `null`
 * - AdaptiveBranch -> removes ID from `baseActivityId`, `alternativeActivityIds`, `parallelActivityIds`
 * - Recalculates derived stage durationMinutes & linkedOutcomeIds
 */
export function deleteLearningActivity(
  draft: LessonDraft,
  activityId: string,
  options: DeleteActivityOptions = {}
): LessonDraft {
  const existingActivities = draft.learningActivities ?? [];
  const nextActivities = existingActivities.filter((a) => a.id !== activityId);
  const liveActivityIds = new Set(nextActivities.map((a) => a.id));

  const validRebindId =
    options.taskPolicy === 'rebind' &&
    options.rebindToActivityId &&
    options.rebindToActivityId !== activityId &&
    liveActivityIds.has(options.rebindToActivityId)
      ? options.rebindToActivityId
      : null;

  const nextTasks: WorksheetTask[] = (draft.materials?.worksheetTasks ?? []).map((task) => {
    if (task.activityId !== activityId) return task;
    return {
      ...task,
      activityId: validRebindId,
    };
  });

  const nextCheckpoints = (draft.formativeCheckpoints ?? []).map((cp) =>
    cp.activityId === activityId ? { ...cp, activityId: undefined } : cp
  );

  const nextAdvancedMaterials = (draft.materials?.advancedMaterials ?? []).map((m) =>
    m.targetActivityId === activityId ? { ...m, targetActivityId: null } : m
  );

  const nextBranches: AdaptiveBranch[] = [];
  for (const branch of draft.adaptiveBranches ?? []) {
    const baseId = resolveBranchBaseActivityId(branch);
    const wasBase = baseId === activityId;
    const nextBaseId = wasBase ? null : baseId;
    const nextAlt = (branch.alternativeActivityIds ?? []).filter((id) => id !== activityId);
    const nextPar = (branch.parallelActivityIds ?? []).filter((id) => id !== activityId);

    if (
      options.removeOrphanedBranches &&
      wasBase &&
      nextAlt.length === 0 &&
      nextPar.length === 0
    ) {
      continue;
    }

    nextBranches.push({
      ...branch,
      baseActivityId: nextBaseId,
      targetActivityId: nextBaseId ?? undefined,
      alternativeActivityIds: nextAlt,
      parallelActivityIds: nextPar,
    });
  }

  return bumpRevision(
    synchronizeDerivedFields({
      ...draft,
      learningActivities: nextActivities,
      formativeCheckpoints: nextCheckpoints,
      adaptiveBranches: nextBranches,
      materials: {
        ...draft.materials,
        worksheetTasks: nextTasks,
        advancedMaterials: nextAdvancedMaterials,
      },
    })
  );
}

/**
 * Binds or unbinds a WorksheetTask to a LearningActivity strictly by stable `activityId`.
 * Rejects binding to a non-existent activityId.
 */
export function bindWorksheetTaskToActivity(
  draft: LessonDraft,
  taskId: string,
  activityId: string | null
): MutationResult {
  const tasks = draft.materials?.worksheetTasks ?? [];
  const targetTask = tasks.find((t) => t.id === taskId);
  if (!targetTask) {
    return { ok: false, draft, error: `Задание рабочего листа "${taskId}" не найдено.` };
  }

  if (activityId !== null) {
    const exists = (draft.learningActivities ?? []).some((a) => a.id === activityId);
    if (!exists) {
      return {
        ok: false,
        draft,
        error: `Невозможно привязать задание "${taskId}": активность "${activityId}" не найдена.`,
      };
    }
  }

  const nextTasks = tasks.map((t) => (t.id === taskId ? { ...t, activityId } : t));

  return {
    ok: true,
    draft: bumpRevision(
      synchronizeDerivedFields({
        ...draft,
        materials: {
          ...draft.materials,
          worksheetTasks: nextTasks,
        },
      })
    ),
  };
}

export function upsertWorksheetTask(draft: LessonDraft, task: WorksheetTask): MutationResult {
  if (task.activityId) {
    const actExists = (draft.learningActivities ?? []).some((a) => a.id === task.activityId);
    if (!actExists) {
      return {
        ok: false,
        draft,
        error: `Задание "${task.id}" ссылается на несуществующую активность "${task.activityId}".`,
      };
    }
  }

  let nextSources = ensureNormalizedSources(draft);
  let resolvedSourceId = task.sourceId ?? null;

  if (task.sourceRecord) {
    const srcId = resolvedSourceId || task.sourceRecord.id || `src-${task.id}`;
    resolvedSourceId = srcId;
    const normalizedSrc: SourceRecord = { ...task.sourceRecord, id: srcId };
    const sIdx = nextSources.findIndex((s) => s.id === srcId);
    nextSources =
      sIdx >= 0
        ? nextSources.map((s, i) => (i === sIdx ? normalizedSrc : s))
        : [...nextSources, normalizedSrc];
  } else if (resolvedSourceId && !nextSources.some((s) => s.id === resolvedSourceId)) {
    return {
      ok: false,
      draft,
      error: `Задание "${task.id}" ссылается на несуществующий источник "${resolvedSourceId}".`,
    };
  }

  const normalizedTask: WorksheetTask = {
    ...task,
    activityId: task.activityId ?? null,
    sourceId: resolvedSourceId,
  };

  const tasks = draft.materials?.worksheetTasks ?? [];
  const idx = tasks.findIndex((t) => t.id === task.id);
  const nextTasks =
    idx >= 0 ? tasks.map((t, i) => (i === idx ? normalizedTask : t)) : [...tasks, normalizedTask];

  return {
    ok: true,
    draft: bumpRevision(
      synchronizeDerivedFields({
        ...draft,
        sources: nextSources,
        materials: {
          ...draft.materials,
          worksheetTasks: nextTasks,
        },
      })
    ),
  };
}

export function upsertSourceRecord(draft: LessonDraft, source: SourceRecord): LessonDraft {
  const existing = ensureNormalizedSources(draft);
  const idx = existing.findIndex((s) => s.id === source.id);
  const nextSources =
    idx >= 0 ? existing.map((s, i) => (i === idx ? { ...source } : s)) : [...existing, { ...source }];

  return bumpRevision(
    synchronizeDerivedFields({
      ...draft,
      sources: nextSources,
    })
  );
}

export function deleteSourceRecord(draft: LessonDraft, sourceId: string): LessonDraft {
  const nextSources = ensureNormalizedSources(draft).filter((s) => s.id !== sourceId);
  const nextActivities = (draft.learningActivities ?? []).map((a) => ({
    ...a,
    sourceIds: (a.sourceIds ?? []).filter((id) => id !== sourceId),
  }));
  const nextTasks = (draft.materials?.worksheetTasks ?? []).map((t) =>
    t.sourceId === sourceId || t.sourceRecord?.id === sourceId
      ? { ...t, sourceId: null, sourceRecord: undefined }
      : t
  );

  return bumpRevision(
    synchronizeDerivedFields({
      ...draft,
      sources: nextSources,
      learningActivities: nextActivities,
      materials: {
        ...draft.materials,
        sources: nextSources,
        worksheetTasks: nextTasks,
      },
    })
  );
}

/**
 * Adds or updates an AdaptiveBranch strictly validated against live stage and activity IDs.
 */
export function upsertAdaptiveBranch(draft: LessonDraft, branch: AdaptiveBranch): MutationResult {
  const stageIds = new Set((draft.stages ?? []).map((s) => s.id));
  const activityIds = new Set((draft.learningActivities ?? []).map((a) => a.id));

  if (branch.targetStageId && !stageIds.has(branch.targetStageId)) {
    return {
      ok: false,
      draft,
      error: `Ветвление "${branch.id}" ссылается на несуществующий этап "${branch.targetStageId}".`,
    };
  }
  const baseId = resolveBranchBaseActivityId(branch);
  if (baseId && !activityIds.has(baseId)) {
    return {
      ok: false,
      draft,
      error: `Ветвление "${branch.id}" ссылается на несуществующую базовую активность "${baseId}".`,
    };
  }
  for (const altId of branch.alternativeActivityIds ?? []) {
    if (!activityIds.has(altId)) {
      return {
        ok: false,
        draft,
        error: `Ветвление "${branch.id}" ссылается на несуществующую альтернативную активность "${altId}".`,
      };
    }
  }
  for (const parId of branch.parallelActivityIds ?? []) {
    if (!activityIds.has(parId)) {
      return {
        ok: false,
        draft,
        error: `Ветвление "${branch.id}" ссылается на несуществующую параллельную активность "${parId}".`,
      };
    }
  }

  const normalized: AdaptiveBranch = {
    ...branch,
    baseActivityId: baseId,
    targetActivityId: baseId ?? undefined,
    alternativeActivityIds: uniqueStrings(branch.alternativeActivityIds ?? []),
    parallelActivityIds: uniqueStrings(branch.parallelActivityIds ?? []),
    preservedOutcomeIds: uniqueStrings(branch.preservedOutcomeIds ?? []),
  };

  const existing = draft.adaptiveBranches ?? [];
  const idx = existing.findIndex((b) => b.id === normalized.id);
  const nextBranches =
    idx >= 0
      ? existing.map((b, i) => (i === idx ? normalized : b))
      : [...existing, normalized];

  return {
    ok: true,
    draft: bumpRevision(
      synchronizeDerivedFields({
        ...draft,
        adaptiveBranches: nextBranches,
      })
    ),
  };
}

export function deleteAdaptiveBranch(draft: LessonDraft, branchId: string): LessonDraft {
  return bumpRevision(
    synchronizeDerivedFields({
      ...draft,
      adaptiveBranches: (draft.adaptiveBranches ?? []).filter((b) => b.id !== branchId),
    })
  );
}

/**
 * Binds an AdvancedMaterialItem strictly to stable `targetStageId` (and optional `targetActivityId`)
 * rather than fragile stage titles.
 */
export function bindAdvancedMaterialToStage(
  draft: LessonDraft,
  materialId: string,
  targetStageId: string | null,
  targetActivityId?: string | null
): MutationResult {
  const materials = draft.materials?.advancedMaterials ?? [];
  const mat = materials.find((m) => m.id === materialId);
  if (!mat) {
    return { ok: false, draft, error: `Дидактический инструмент "${materialId}" не найден.` };
  }
  if (targetStageId !== null && !(draft.stages ?? []).some((s) => s.id === targetStageId)) {
    return { ok: false, draft, error: `Этап "${targetStageId}" не найден.` };
  }
  if (
    targetActivityId !== undefined &&
    targetActivityId !== null &&
    !(draft.learningActivities ?? []).some((a) => a.id === targetActivityId)
  ) {
    return { ok: false, draft, error: `Активность "${targetActivityId}" не найдена.` };
  }

  const nextMaterials = materials.map((m) =>
    m.id === materialId
      ? {
          ...m,
          targetStageId,
          ...(targetActivityId !== undefined ? { targetActivityId } : {}),
        }
      : m
  );

  return {
    ok: true,
    draft: bumpRevision(
      synchronizeDerivedFields({
        ...draft,
        materials: {
          ...draft.materials,
          advancedMaterials: nextMaterials,
        },
      })
    ),
  };
}
