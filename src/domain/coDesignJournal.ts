import type {
  AuraExpertModeId,
  CoDesignDecisionActor,
  CoDesignDecisionEntry,
  CoDesignDecisionStatus,
  CoDesignEntityRef,
  CoDesignEntityType,
  CoDesignPhase,
  CoDesignSession,
  LessonDraft,
  StepId,
} from '../types/lesson';

export interface RecordDecisionInput {
  phase: CoDesignPhase;
  actor: CoDesignDecisionActor;
  status?: CoDesignDecisionStatus;
  summary: string;
  rationale?: string;
  entityRefs?: CoDesignEntityRef[];
  relatedStageIds?: string[];
  relatedActivityIds?: string[];
  relatedOutcomeIds?: string[];
  patchId?: string;
  revisionBefore?: number;
  revisionAfter?: number;
  contextStep?: StepId;
  expertMode?: AuraExpertModeId;
  timestamp?: string;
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

function uniqueEntityRefs(refs: CoDesignEntityRef[]): CoDesignEntityRef[] {
  const seen = new Set<string>();
  const out: CoDesignEntityRef[] = [];
  for (const ref of refs) {
    if (!ref || !ref.type || !ref.id?.trim()) continue;
    const key = `${ref.type}::${ref.id.trim()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ type: ref.type, id: ref.id.trim() });
  }
  return out;
}

export function createCoDesignSession(draft: Pick<LessonDraft, 'id' | 'agent'>): CoDesignSession {
  const now = new Date().toISOString();
  return {
    id: `codesign-${draft.id}`,
    lessonId: draft.id,
    startedAt: now,
    updatedAt: now,
    currentPhase: 'diagnose',
    collaborationMode: draft.agent?.collaborationMode ?? 'co_design',
    challengeLevel: draft.agent?.challengeLevel ?? 'mentor',
    decisions: [],
  };
}

export function ensureCoDesignSession(
  draft: Pick<LessonDraft, 'id' | 'agent' | 'coDesignSession'>
): CoDesignSession {
  const existing = draft.coDesignSession;
  if (existing && typeof existing === 'object') {
    return {
      id: typeof existing.id === 'string' && existing.id.trim() ? existing.id : `codesign-${draft.id}`,
      lessonId: draft.id,
      startedAt:
        typeof existing.startedAt === 'string' && existing.startedAt
          ? existing.startedAt
          : new Date().toISOString(),
      updatedAt:
        typeof existing.updatedAt === 'string' && existing.updatedAt
          ? existing.updatedAt
          : new Date().toISOString(),
      currentPhase: existing.currentPhase ?? 'diagnose',
      collaborationMode:
        existing.collaborationMode ?? draft.agent?.collaborationMode ?? 'co_design',
      challengeLevel: existing.challengeLevel ?? draft.agent?.challengeLevel ?? 'mentor',
      decisions: Array.isArray(existing.decisions)
        ? existing.decisions.map((d) => ({
            ...d,
            entityRefs: uniqueEntityRefs(Array.isArray(d.entityRefs) ? d.entityRefs : []),
            relatedStageIds: uniqueStrings(Array.isArray(d.relatedStageIds) ? d.relatedStageIds : []),
            relatedActivityIds: uniqueStrings(
              Array.isArray(d.relatedActivityIds) ? d.relatedActivityIds : []
            ),
            relatedOutcomeIds: uniqueStrings(
              Array.isArray(d.relatedOutcomeIds) ? d.relatedOutcomeIds : []
            ),
          }))
        : [],
    };
  }
  return createCoDesignSession(draft);
}

/**
 * Records a structured Teacher/Aura decision bound strictly to stable entity IDs
 * (stages, activities, outcomes, tasks, branches, sources) so renaming titles never
 * orphans journal entries.
 */
export function recordCoDesignDecision(
  draft: LessonDraft,
  input: RecordDecisionInput
): { draft: LessonDraft; decision: CoDesignDecisionEntry } {
  const session = ensureCoDesignSession(draft);
  const now = input.timestamp ?? new Date().toISOString();

  const stageIds = uniqueStrings([
    ...(input.relatedStageIds ?? []),
    ...(input.entityRefs ?? []).filter((r) => r.type === 'stage').map((r) => r.id),
  ]);
  const activityIds = uniqueStrings([
    ...(input.relatedActivityIds ?? []),
    ...(input.entityRefs ?? []).filter((r) => r.type === 'activity').map((r) => r.id),
  ]);
  const outcomeIds = uniqueStrings([
    ...(input.relatedOutcomeIds ?? []),
    ...(input.entityRefs ?? []).filter((r) => r.type === 'outcome').map((r) => r.id),
  ]);

  const mergedRefs = uniqueEntityRefs([
    ...(input.entityRefs ?? []),
    ...stageIds.map((id): CoDesignEntityRef => ({ type: 'stage', id })),
    ...activityIds.map((id): CoDesignEntityRef => ({ type: 'activity', id })),
    ...outcomeIds.map((id): CoDesignEntityRef => ({ type: 'outcome', id })),
  ]);

  const decision: CoDesignDecisionEntry = {
    id: `dec-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: now,
    phase: input.phase,
    actor: input.actor,
    status: input.status ?? 'agreed',
    summary: input.summary.trim(),
    rationale: (input.rationale ?? '').trim(),
    entityRefs: mergedRefs,
    relatedStageIds: stageIds,
    relatedActivityIds: activityIds,
    relatedOutcomeIds: outcomeIds,
    patchId: input.patchId,
    revisionBefore: input.revisionBefore ?? draft.revisionId ?? 1,
    revisionAfter: input.revisionAfter ?? (draft.revisionId ?? 1) + 1,
    contextStep: input.contextStep,
    expertMode: input.expertMode,
  };

  const nextSession: CoDesignSession = {
    ...session,
    updatedAt: now,
    currentPhase: input.phase,
    decisions: [...session.decisions, decision],
  };

  return {
    decision,
    draft: {
      ...draft,
      coDesignSession: nextSession,
      revisionId: (draft.revisionId ?? 1) + 1,
      updatedAt: now,
    },
  };
}

export function supersedeCoDesignDecision(
  draft: LessonDraft,
  decisionId: string,
  note?: string
): LessonDraft {
  const session = ensureCoDesignSession(draft);
  const now = new Date().toISOString();
  const nextDecisions = session.decisions.map((d) =>
    d.id === decisionId
      ? {
          ...d,
          status: 'superseded' as const,
          rationale: note ? `${d.rationale ? `${d.rationale} | ` : ''}Заменено: ${note}` : d.rationale,
        }
      : d
  );

  return {
    ...draft,
    coDesignSession: {
      ...session,
      updatedAt: now,
      decisions: nextDecisions,
    },
    revisionId: (draft.revisionId ?? 1) + 1,
    updatedAt: now,
  };
}

/**
 * Safely reconciles a CoDesignSession after rolling back to an earlier revision:
 * keeps complete auditability without breaking state or throwing on missing IDs.
 */
export function reconcileJournalAfterRollback(
  session: CoDesignSession | null | undefined,
  restoredRevisionId: number
): CoDesignSession | null {
  if (!session) return null;
  const now = new Date().toISOString();
  return {
    ...session,
    updatedAt: now,
    decisions: (session.decisions ?? []).map((d) => {
      if (
        d.status === 'agreed' &&
        typeof d.revisionAfter === 'number' &&
        d.revisionAfter > restoredRevisionId
      ) {
        return { ...d, status: 'reverted' as const };
      }
      return d;
    }),
  };
}

export function getDecisionsForEntity(
  session: CoDesignSession | null | undefined,
  entityType: CoDesignEntityType,
  entityId: string
): CoDesignDecisionEntry[] {
  if (!session?.decisions?.length || !entityId) return [];
  return session.decisions.filter((d) => {
    if (d.entityRefs.some((r) => r.type === entityType && r.id === entityId)) {
      return true;
    }
    if (entityType === 'stage' && d.relatedStageIds.includes(entityId)) return true;
    if (entityType === 'activity' && d.relatedActivityIds.includes(entityId)) return true;
    if (entityType === 'outcome' && d.relatedOutcomeIds.includes(entityId)) return true;
    return false;
  });
}

export function getAgreedDecisions(
  session: CoDesignSession | null | undefined
): CoDesignDecisionEntry[] {
  if (!session?.decisions?.length) return [];
  return session.decisions.filter((d) => d.status === 'agreed');
}

/**
 * Formats active agreed CoDesignSession decisions for Aura context by resolving
 * live stage/activity/outcome titles via their stable IDs.
 */
export function formatActiveCoDesignDecisionsForAura(draft: LessonDraft): string[] {
  const agreed = getAgreedDecisions(draft.coDesignSession);
  if (agreed.length === 0) return [];

  const stagesById = new Map((draft.stages ?? []).map((s) => [s.id, s.title]));
  const activitiesById = new Map((draft.learningActivities ?? []).map((a) => [a.id, a.title]));
  const outcomesById = new Map((draft.learningOutcomes ?? []).map((o) => [o.id, o.text]));

  return agreed.slice(-20).map((d) => {
    const resolvedTargets = d.entityRefs.map((ref) => {
      if (ref.type === 'stage') {
        const title = stagesById.get(ref.id);
        return title ? `этап[${ref.id}: «${title}»]` : `этап[${ref.id}]`;
      }
      if (ref.type === 'activity') {
        const title = activitiesById.get(ref.id);
        return title ? `активность[${ref.id}: «${title}»]` : `активность[${ref.id}]`;
      }
      if (ref.type === 'outcome') {
        const text = outcomesById.get(ref.id);
        return text ? `результат[${ref.id}: «${text.slice(0, 50)}»]` : `результат[${ref.id}]`;
      }
      return `${ref.type}[${ref.id}]`;
    });

    const targetSuffix = resolvedTargets.length > 0 ? ` → ${resolvedTargets.join(', ')}` : '';
    return `[${d.phase} | ${d.actor} | ${d.timestamp.slice(0, 10)}] ${d.summary}${targetSuffix}${
      d.rationale ? ` (обоснование: ${d.rationale})` : ''
    }`;
  });
}
