import type {
  ActivityKind,
  AdaptiveBranch,
  AssessmentCriterion,
  LearningActivity,
  LearningEvidence,
  LearningOutcome,
  LessonDraft,
  LessonStage,
  SourceRecord,
} from '../types/lesson';

export interface AlignmentMatrixRow {
  outcomeId: string;
  outcomeText: string;
  category: LearningOutcome['category'];
  isPriority: boolean;
  entryDiagnosticLinked: boolean;
  formativeCheckpoints: string[];
  activities: { id: string; stageId: string; title: string; stageTitle: string; minutes: number }[];
  evidences: { id: string; productTitle: string }[];
  tasks: { id: string; title: string; activityId: string | null }[];
  criteria: { id: string; criterion: string; maxPoints: number; hasZeroDescriptor: boolean }[];
  linkStatus: 'aligned_by_id' | 'partial_link' | 'unaligned';
}

export interface ParallelBranchOverflow {
  branchId: string;
  stageId: string;
  baseActivityId: string | null;
  parallelActivityId: string;
  parallelMinutes: number;
  allowedMinutes: number;
}

export interface HonestTimingBreakdown {
  targetMinutes: number;
  coreStagesMinutes: number;
  activitiesMinutes: number;
  parallelBranchMinutes: number;
  alternativeBranchMinutes: number;
  reserveMinutes: number;
  optionalBankMinutes: number;
  overloadMinutes: number;
  isOverloaded: boolean;
  stageMismatches: { stageId: string; stageTitle: string; stageMin: number; activitiesMin: number }[];
  parallelOverflows: ParallelBranchOverflow[];
  byKind: Record<ActivityKind, number>;
}

export interface DependencyImpactReport {
  outcomeId: string;
  affectedActivityIds: string[];
  affectedEvidenceIds: string[];
  affectedCriterionIds: string[];
  affectedTaskIds: string[];
  affectedCheckpointIds: string[];
  affectedBranchIds: string[];
  totalAffected: number;
}

export interface ActivityDependencyImpactReport {
  activityId: string;
  affectedTaskIds: string[];
  affectedBranchIds: string[];
  affectedCheckpointIds: string[];
  affectedMaterialIds: string[];
  totalAffected: number;
}

export interface GraphIntegrityIssue {
  code:
    | 'duplicate_id'
    | 'dangling_stage_ref'
    | 'dangling_activity_ref'
    | 'dangling_outcome_ref'
    | 'dangling_criterion_ref'
    | 'dangling_evidence_ref'
    | 'dangling_source_ref'
    | 'branch_missing_targets';
  severity: 'error' | 'warning';
  entityType: string;
  entityId: string;
  missingRefId?: string;
  message: string;
}

export interface GraphIntegrityReport {
  isValid: boolean;
  errorCount: number;
  warningCount: number;
  issues: GraphIntegrityIssue[];
}

/**
 * Ensures normalized LearningOutcome entities exist as a single ID-addressable collection.
 * When canonical `draft.learningOutcomes` is already populated, preserves all IDs verbatim
 * (so editing outcome text NEVER regenerates or breaks IDs).
 * Only synthesizes from legacy `draft.goals.*` arrays when `draft.learningOutcomes` is absent/empty.
 */
export function ensureNormalizedOutcomes(draft: LessonDraft): LearningOutcome[] {
  const existing = Array.isArray(draft.learningOutcomes) ? draft.learningOutcomes : [];
  if (existing.length > 0) {
    return existing.map((item, idx) => ({
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `R${idx + 1}`,
      category: item.category ?? 'subject',
      text: (item.text ?? '').trim(),
      isPriority: Boolean(item.isPriority),
    }));
  }

  const result: LearningOutcome[] = [];
  let seq = 1;

  const pushList = (
    items: string[],
    category: LearningOutcome['category'],
    defaultPriorityCount: number
  ) => {
    items.forEach((raw, idx) => {
      const text = (raw ?? '').trim();
      if (!text) return;
      result.push({
        id: `R${seq}`,
        category,
        text,
        isPriority: idx < defaultPriorityCount,
      });
      seq += 1;
    });
  };

  pushList(draft.goals?.subjectResults ?? [], 'subject', 3);
  pushList(draft.goals?.cognitiveUud ?? [], 'cognitive_uud', 2);
  pushList(draft.goals?.regulatoryUud ?? [], 'regulatory_uud', 1);
  pushList(draft.goals?.communicativeUud ?? [], 'communicative_uud', 1);
  pushList(draft.goals?.personalResults ?? [], 'personal', 1);

  return result;
}

/**
 * Canonical normalized SourceRecord registry.
 * Merges `draft.sources`, legacy `draft.materials.sources`, and inline `worksheetTasks[].sourceRecord`
 * keyed strictly by `SourceRecord.id` without duplicating entries.
 */
export function ensureNormalizedSources(draft: LessonDraft): SourceRecord[] {
  const byId = new Map<string, SourceRecord>();

  const register = (src: SourceRecord | undefined | null) => {
    if (!src || typeof src !== 'object') return;
    const id = typeof src.id === 'string' && src.id.trim() ? src.id.trim() : '';
    if (!id) return;
    if (!byId.has(id)) {
      byId.set(id, { ...src, id });
    }
  };

  for (const s of draft.sources ?? []) register(s);
  for (const s of draft.materials?.sources ?? []) register(s);
  for (const task of draft.materials?.worksheetTasks ?? []) {
    if (task.sourceRecord) {
      const id =
        task.sourceId?.trim() ||
        task.sourceRecord.id?.trim() ||
        `src-${task.id}`;
      register({ ...task.sourceRecord, id });
    }
  }

  return Array.from(byId.values());
}

function inferActivityKindFromStage(stage: LessonStage, idx: number, total: number): ActivityKind {
  const text = `${stage.title} ${stage.stageGoal ?? ''} ${stage.methodUsed}`.toLowerCase();
  if (idx === 0 || text.includes('орг') || text.includes('мотивац')) return 'organization';
  if (text.includes('рефлекс') || text.includes('итог') || idx === total - 1) return 'reflection';
  if (text.includes('диагност') || text.includes('актуал') || text.includes('входн')) return 'diagnostic';
  if (
    text.includes('источник') ||
    text.includes('исслед') ||
    text.includes('кейс') ||
    text.includes('гипотез')
  )
    return 'source_study';
  if (
    text.includes('дискусс') ||
    text.includes('аргумент') ||
    text.includes('обсужд') ||
    text.includes('защит')
  )
    return 'discussion';
  if (text.includes('практик') || text.includes('закреп') || text.includes('примен')) return 'practice';
  if (text.includes('оцен') || text.includes('провер') || text.includes('обратн')) return 'feedback';
  return 'instruction';
}

/**
 * Ensures LearningActivity[] stays synchronized with LessonStage[] strictly by stable `stage.id`.
 * Preserves all existing rich activity links (including alternative/parallel/remedial branches).
 */
export function ensureLearningActivities(draft: LessonDraft): LearningActivity[] {
  const stages = Array.isArray(draft.stages) ? draft.stages : [];
  const existing = Array.isArray(draft.learningActivities) ? draft.learningActivities : [];
  const stageIdSet = new Set(stages.map((s) => s.id));

  // Keep valid existing activities bound to live stage IDs
  const kept = existing.filter((a) => stageIdSet.has(a.stageId));
  const stagesWithCoreActivities = new Set(
    kept.filter((a) => a.branchType === 'core').map((a) => a.stageId)
  );

  const outcomes = ensureNormalizedOutcomes(draft);
  const priorityOutcomeIds = outcomes.filter((o) => o.isPriority).map((o) => o.id);
  const criteria = draft.materials?.criteria ?? [];
  const evidences = draft.learningEvidences ?? [];

  const synthesized: LearningActivity[] = [...kept];

  stages.forEach((stage, idx) => {
    if (stagesWithCoreActivities.has(stage.id)) return;
    const kind = inferActivityKindFromStage(stage, idx, stages.length);
    const linkedOutcomes =
      stage.linkedOutcomeIds && stage.linkedOutcomeIds.length > 0
        ? stage.linkedOutcomeIds
        : priorityOutcomeIds.slice(0, Math.min(2, priorityOutcomeIds.length));

    const linkedEvidenceIds = evidences
      .filter((e) => e.outcomeIds.some((oid) => linkedOutcomes.includes(oid)))
      .map((e) => e.id);
    const linkedCriterionIds = criteria
      .filter((c) => (c.outcomeIds ?? []).some((oid) => linkedOutcomes.includes(oid)))
      .map((c) => c.id);

    synthesized.push({
      id: `act-${stage.id}-1`,
      stageId: stage.id,
      order: idx + 1,
      title: stage.title.replace(/^\d+\.\s*/, '') || `Активность ${idx + 1}`,
      kind,
      minutes: Math.max(1, Number(stage.durationMinutes) || 1),
      teacherAction: stage.teacherActivity,
      studentCognitiveAction: stage.studentActivity,
      workForm: stage.workForm || 'Фронтальная',
      outcomeIds: linkedOutcomes,
      evidenceIds: linkedEvidenceIds,
      criterionIds: linkedCriterionIds,
      sourceIds: [],
      resourceIds: [],
      branchType: 'core',
    });
  });

  return synthesized;
}

/**
 * Helper resolving a branch's canonical base activity ID (handling legacy targetActivityId).
 */
export function resolveBranchBaseActivityId(branch: AdaptiveBranch): string | null {
  const id = (branch.baseActivityId ?? branch.targetActivityId ?? '').trim();
  return id || null;
}

/**
 * Validates referential integrity across the entire Single-Source-of-Truth lesson graph:
 * strictly checks stable IDs (stages, outcomes, activities, tasks, sources, branches,
 * checkpoints, advanced materials) so no dangling or duplicate IDs hide silently.
 */
export function validateGraphIntegrity(draft: LessonDraft): GraphIntegrityReport {
  const issues: GraphIntegrityIssue[] = [];

  const stages = draft.stages ?? [];
  const outcomes = ensureNormalizedOutcomes(draft);
  const activities = Array.isArray(draft.learningActivities) ? draft.learningActivities : [];
  const sources = ensureNormalizedSources(draft);
  const evidences = draft.learningEvidences ?? [];
  const criteria = draft.materials?.criteria ?? [];
  const tasks = draft.materials?.worksheetTasks ?? [];
  const branches = draft.adaptiveBranches ?? [];
  const checkpoints = draft.formativeCheckpoints ?? [];
  const advancedMaterials = draft.materials?.advancedMaterials ?? [];

  const checkDuplicates = (items: { id: string }[], entityType: string) => {
    const seen = new Set<string>();
    for (const item of items) {
      const id = (item.id ?? '').trim();
      if (!id) continue;
      if (seen.has(id)) {
        issues.push({
          code: 'duplicate_id',
          severity: 'error',
          entityType,
          entityId: id,
          message: `Обнаружен дублирующийся идентификатор ${entityType}: "${id}".`,
        });
      }
      seen.add(id);
    }
    return seen;
  };

  const stageIds = checkDuplicates(stages, 'stage');
  const outcomeIds = checkDuplicates(outcomes, 'outcome');
  const activityIds = checkDuplicates(activities, 'activity');
  const sourceIds = checkDuplicates(sources, 'source');
  const evidenceIds = checkDuplicates(evidences, 'evidence');
  const criterionIds = checkDuplicates(criteria, 'criterion');
  checkDuplicates(tasks, 'worksheet_task');
  checkDuplicates(branches, 'adaptive_branch');

  // 1. LearningActivity references
  for (const act of activities) {
    if (!stageIds.has(act.stageId)) {
      issues.push({
        code: 'dangling_stage_ref',
        severity: 'error',
        entityType: 'activity',
        entityId: act.id,
        missingRefId: act.stageId,
        message: `Активность "${act.id}" ссылается на несуществующий этап "${act.stageId}".`,
      });
    }
    for (const oid of act.outcomeIds ?? []) {
      if (!outcomeIds.has(oid)) {
        issues.push({
          code: 'dangling_outcome_ref',
          severity: 'error',
          entityType: 'activity',
          entityId: act.id,
          missingRefId: oid,
          message: `Активность "${act.id}" ссылается на несуществующий результат "${oid}".`,
        });
      }
    }
    for (const eid of act.evidenceIds ?? []) {
      if (!evidenceIds.has(eid)) {
        issues.push({
          code: 'dangling_evidence_ref',
          severity: 'error',
          entityType: 'activity',
          entityId: act.id,
          missingRefId: eid,
          message: `Активность "${act.id}" ссылается на несуществующее доказательство "${eid}".`,
        });
      }
    }
    for (const cid of act.criterionIds ?? []) {
      if (!criterionIds.has(cid)) {
        issues.push({
          code: 'dangling_criterion_ref',
          severity: 'error',
          entityType: 'activity',
          entityId: act.id,
          missingRefId: cid,
          message: `Активность "${act.id}" ссылается на несуществующий критерий "${cid}".`,
        });
      }
    }
    for (const sid of act.sourceIds ?? []) {
      if (!sourceIds.has(sid)) {
        issues.push({
          code: 'dangling_source_ref',
          severity: 'error',
          entityType: 'activity',
          entityId: act.id,
          missingRefId: sid,
          message: `Активность "${act.id}" ссылается на несуществующий источник "${sid}".`,
        });
      }
    }
  }

  // 2. WorksheetTask <-> LearningActivity & SourceRecord & Outcomes & Criteria
  for (const task of tasks) {
    if (task.activityId && !activityIds.has(task.activityId)) {
      issues.push({
        code: 'dangling_activity_ref',
        severity: 'error',
        entityType: 'worksheet_task',
        entityId: task.id,
        missingRefId: task.activityId,
        message: `Задание рабочего листа "${task.id}" ссылается на несуществующую активность "${task.activityId}".`,
      });
    }
    if (task.sourceId && !sourceIds.has(task.sourceId)) {
      issues.push({
        code: 'dangling_source_ref',
        severity: 'error',
        entityType: 'worksheet_task',
        entityId: task.id,
        missingRefId: task.sourceId,
        message: `Задание рабочего листа "${task.id}" ссылается на несуществующий источник "${task.sourceId}".`,
      });
    }
    for (const oid of task.linkedOutcomeIds ?? []) {
      if (!outcomeIds.has(oid)) {
        issues.push({
          code: 'dangling_outcome_ref',
          severity: 'error',
          entityType: 'worksheet_task',
          entityId: task.id,
          missingRefId: oid,
          message: `Задание рабочего листа "${task.id}" ссылается на несуществующий результат "${oid}".`,
        });
      }
    }
    for (const cid of task.linkedCriterionIds ?? []) {
      if (!criterionIds.has(cid)) {
        issues.push({
          code: 'dangling_criterion_ref',
          severity: 'error',
          entityType: 'worksheet_task',
          entityId: task.id,
          missingRefId: cid,
          message: `Задание рабочего листа "${task.id}" ссылается на несуществующий критерий "${cid}".`,
        });
      }
    }
  }

  // 3. AdaptiveBranch references (stage, baseActivity, alternativeActivityIds, parallelActivityIds, preservedOutcomeIds)
  for (const branch of branches) {
    if (branch.targetStageId && !stageIds.has(branch.targetStageId)) {
      issues.push({
        code: 'dangling_stage_ref',
        severity: 'error',
        entityType: 'adaptive_branch',
        entityId: branch.id,
        missingRefId: branch.targetStageId,
        message: `Ветвление "${branch.id}" ссылается на несуществующий этап "${branch.targetStageId}".`,
      });
    }
    const baseId = resolveBranchBaseActivityId(branch);
    if (baseId && !activityIds.has(baseId)) {
      issues.push({
        code: 'dangling_activity_ref',
        severity: 'error',
        entityType: 'adaptive_branch',
        entityId: branch.id,
        missingRefId: baseId,
        message: `Ветвление "${branch.id}" ссылается на несуществующую базовую активность "${baseId}".`,
      });
    }
    const altIds = Array.isArray(branch.alternativeActivityIds) ? branch.alternativeActivityIds : [];
    const parIds = Array.isArray(branch.parallelActivityIds) ? branch.parallelActivityIds : [];
    for (const aid of altIds) {
      if (!activityIds.has(aid)) {
        issues.push({
          code: 'dangling_activity_ref',
          severity: 'error',
          entityType: 'adaptive_branch',
          entityId: branch.id,
          missingRefId: aid,
          message: `Ветвление "${branch.id}" ссылается на несуществующую альтернативную активность "${aid}".`,
        });
      }
    }
    for (const pid of parIds) {
      if (!activityIds.has(pid)) {
        issues.push({
          code: 'dangling_activity_ref',
          severity: 'error',
          entityType: 'adaptive_branch',
          entityId: branch.id,
          missingRefId: pid,
          message: `Ветвление "${branch.id}" ссылается на несуществующую параллельную активность "${pid}".`,
        });
      }
    }
    if (branch.branchMode === 'alternative' && altIds.length === 0) {
      issues.push({
        code: 'branch_missing_targets',
        severity: 'warning',
        entityType: 'adaptive_branch',
        entityId: branch.id,
        message: `Альтернативное ветвление "${branch.id}" не привязано ни к одной альтернативной активности по ID.`,
      });
    }
    if (branch.branchMode === 'parallel' && parIds.length === 0) {
      issues.push({
        code: 'branch_missing_targets',
        severity: 'warning',
        entityType: 'adaptive_branch',
        entityId: branch.id,
        message: `Параллельное ветвление "${branch.id}" не привязано ни к одной параллельной активности по ID.`,
      });
    }
    for (const oid of branch.preservedOutcomeIds ?? []) {
      if (!outcomeIds.has(oid)) {
        issues.push({
          code: 'dangling_outcome_ref',
          severity: 'error',
          entityType: 'adaptive_branch',
          entityId: branch.id,
          missingRefId: oid,
          message: `Ветвление "${branch.id}" ссылается на несуществующий сохраняемый результат "${oid}".`,
        });
      }
    }
  }

  // 4. FormativeCheckpoint references
  for (const cp of checkpoints) {
    if (cp.stageId && !stageIds.has(cp.stageId)) {
      issues.push({
        code: 'dangling_stage_ref',
        severity: 'error',
        entityType: 'formative_checkpoint',
        entityId: cp.id,
        missingRefId: cp.stageId,
        message: `Формирующий чекпоинт "${cp.id}" ссылается на несуществующий этап "${cp.stageId}".`,
      });
    }
    if (cp.activityId && !activityIds.has(cp.activityId)) {
      issues.push({
        code: 'dangling_activity_ref',
        severity: 'error',
        entityType: 'formative_checkpoint',
        entityId: cp.id,
        missingRefId: cp.activityId,
        message: `Формирующий чекпоинт "${cp.id}" ссылается на несуществующую активность "${cp.activityId}".`,
      });
    }
    for (const oid of cp.outcomeIds ?? []) {
      if (!outcomeIds.has(oid)) {
        issues.push({
          code: 'dangling_outcome_ref',
          severity: 'error',
          entityType: 'formative_checkpoint',
          entityId: cp.id,
          missingRefId: oid,
          message: `Формирующий чекпоинт "${cp.id}" ссылается на несуществующий результат "${oid}".`,
        });
      }
    }
  }

  // 5. AdvancedMaterialItem stable stage/activity references
  for (const mat of advancedMaterials) {
    if (mat.targetStageId && !stageIds.has(mat.targetStageId)) {
      issues.push({
        code: 'dangling_stage_ref',
        severity: 'error',
        entityType: 'advanced_material',
        entityId: mat.id,
        missingRefId: mat.targetStageId,
        message: `Дидактический инструмент "${mat.id}" ссылается на несуществующий этап "${mat.targetStageId}".`,
      });
    }
    if (mat.targetActivityId && !activityIds.has(mat.targetActivityId)) {
      issues.push({
        code: 'dangling_activity_ref',
        severity: 'error',
        entityType: 'advanced_material',
        entityId: mat.id,
        missingRefId: mat.targetActivityId,
        message: `Дидактический инструмент "${mat.id}" ссылается на несуществующую активность "${mat.targetActivityId}".`,
      });
    }
  }

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;

  return {
    isValid: errorCount === 0,
    errorCount,
    warningCount,
    issues,
  };
}

/**
 * Computes the Constructive Alignment Matrix strictly from the Single-Source-of-Truth ID graph.
 * Resolves stage titles live by `stageId`, and connects WorksheetTasks both directly
 * (`linkedOutcomeIds`) and transitively through their bound `LearningActivity` (`activityId`).
 */
export function computeAlignmentMatrix(draft: LessonDraft): AlignmentMatrixRow[] {
  const outcomes = ensureNormalizedOutcomes(draft);
  const activities = ensureLearningActivities(draft);
  const activitiesById = new Map(activities.map((a) => [a.id, a]));
  const stagesById = new Map((draft.stages ?? []).map((s) => [s.id, s]));
  const evidences: LearningEvidence[] = draft.learningEvidences ?? [];
  const criteria: AssessmentCriterion[] = draft.materials?.criteria ?? [];
  const tasks = draft.materials?.worksheetTasks ?? [];
  const checkpoints = draft.formativeCheckpoints ?? [];
  const entryDiag = draft.entryDiagnostic ?? null;

  return outcomes.map((outcome) => {
    const matchedActivities = activities
      .filter((a) => a.branchType === 'core' && a.outcomeIds.includes(outcome.id))
      .map((a) => ({
        id: a.id,
        stageId: a.stageId,
        title: a.title,
        stageTitle: stagesById.get(a.stageId)?.title ?? 'Этап',
        minutes: a.minutes,
      }));

    const matchedEvidences = evidences
      .filter((e) => e.outcomeIds.includes(outcome.id))
      .map((e) => ({ id: e.id, productTitle: e.productTitle }));

    const matchedTasks = tasks
      .filter((t) => {
        if ((t.linkedOutcomeIds ?? []).includes(outcome.id)) return true;
        if (t.activityId) {
          const boundAct = activitiesById.get(t.activityId);
          if (boundAct && boundAct.outcomeIds.includes(outcome.id)) return true;
        }
        return false;
      })
      .map((t) => ({ id: t.id, title: t.title, activityId: t.activityId ?? null }));

    const matchedCriteria = criteria
      .filter(
        (c) =>
          (c.outcomeIds ?? []).includes(outcome.id) ||
          (c.evidenceId ? matchedEvidences.some((e) => e.id === c.evidenceId) : false)
      )
      .map((c) => ({
        id: c.id,
        criterion: c.criterion,
        maxPoints: c.maxPoints,
        hasZeroDescriptor: Boolean(c.levelZero && c.levelZero.trim().length >= 6),
      }));

    const matchedCheckpoints = checkpoints
      .filter((cp) => cp.outcomeIds.includes(outcome.id))
      .map((cp) => cp.checkMethod);

    const entryDiagnosticLinked = Boolean(
      entryDiag && entryDiag.outcomeIds.includes(outcome.id)
    );

    const hasActivity = matchedActivities.length > 0;
    const hasAssessment = matchedCriteria.length > 0;
    const hasProduct = matchedEvidences.length > 0 || matchedTasks.length > 0;

    const linkStatus: AlignmentMatrixRow['linkStatus'] =
      hasActivity && hasAssessment && hasProduct
        ? 'aligned_by_id'
        : hasActivity || hasAssessment || hasProduct
        ? 'partial_link'
        : 'unaligned';

    return {
      outcomeId: outcome.id,
      outcomeText: outcome.text,
      category: outcome.category,
      isPriority: outcome.isPriority,
      entryDiagnosticLinked,
      formativeCheckpoints: matchedCheckpoints,
      activities: matchedActivities,
      evidences: matchedEvidences,
      tasks: matchedTasks,
      criteria: matchedCriteria,
      linkStatus,
    };
  });
}

/**
 * Computes honest micro-timing breakdown strictly by stable `stageId` and `activityId`.
 * Core lesson timing sums ONLY `branchType === 'core'` activities (never double-counting
 * alternative or parallel branch tracks), while separately verifying parallel branch durations.
 */
export function computeHonestTimingReport(draft: LessonDraft): HonestTimingBreakdown {
  const targetMinutes = Math.max(15, Number(draft.parameters?.durationMinutes) || 45);
  const stages = draft.stages ?? [];
  const allActivities = ensureLearningActivities(draft);
  const activitiesById = new Map(allActivities.map((a) => [a.id, a]));
  const stagesById = new Map(stages.map((s) => [s.id, s]));

  const coreActivities = allActivities.filter((a) => a.branchType === 'core');
  const parallelActivities = allActivities.filter((a) => a.branchType === 'parallel');
  const alternativeActivities = allActivities.filter(
    (a) =>
      a.branchType === 'alternative' ||
      a.branchType === 'remedial' ||
      a.branchType === 'extension' ||
      a.branchType === 'time_compressed'
  );

  const byKind: Record<ActivityKind, number> = {
    organization: 0,
    instruction: 0,
    diagnostic: 0,
    source_study: 0,
    discussion: 0,
    practice: 0,
    feedback: 0,
    reflection: 0,
    reserve: 0,
  };

  let activitiesMinutes = 0;
  for (const act of coreActivities) {
    const mins = Math.max(0, Number(act.minutes) || 0);
    activitiesMinutes += mins;
    byKind[act.kind] = (byKind[act.kind] ?? 0) + mins;
  }

  const parallelBranchMinutes = parallelActivities.reduce(
    (sum, a) => sum + Math.max(0, Number(a.minutes) || 0),
    0
  );
  const alternativeBranchMinutes = alternativeActivities.reduce(
    (sum, a) => sum + Math.max(0, Number(a.minutes) || 0),
    0
  );

  const coreStagesMinutes = stages.reduce(
    (sum, s) => sum + Math.max(0, Number(s.durationMinutes) || 0),
    0
  );

  // Check if per-stage core LearningActivity minutes diverge from stage.durationMinutes (strictly by stage.id)
  const stageMismatches: HonestTimingBreakdown['stageMismatches'] = [];
  for (const stage of stages) {
    const stageActs = coreActivities.filter((a) => a.stageId === stage.id);
    const actSum = stageActs.reduce((sum, a) => sum + Math.max(0, Number(a.minutes) || 0), 0);
    if (stageActs.length > 0 && actSum !== stage.durationMinutes) {
      stageMismatches.push({
        stageId: stage.id,
        stageTitle: stage.title,
        stageMin: stage.durationMinutes,
        activitiesMin: actSum,
      });
    }
  }

  // Verify parallel branch activities do not exceed their base activity or stage window
  const parallelOverflows: ParallelBranchOverflow[] = [];
  for (const branch of draft.adaptiveBranches ?? []) {
    const baseId = resolveBranchBaseActivityId(branch);
    const baseAct = baseId ? activitiesById.get(baseId) : undefined;
    const stage = branch.targetStageId ? stagesById.get(branch.targetStageId) : undefined;
    const allowedMinutes = baseAct?.minutes ?? stage?.durationMinutes ?? targetMinutes;

    for (const pid of branch.parallelActivityIds ?? []) {
      const pAct = activitiesById.get(pid);
      if (pAct && pAct.minutes > allowedMinutes) {
        parallelOverflows.push({
          branchId: branch.id,
          stageId: branch.targetStageId ?? pAct.stageId,
          baseActivityId: baseId,
          parallelActivityId: pid,
          parallelMinutes: pAct.minutes,
          allowedMinutes,
        });
      }
    }
  }

  const optionalBankMinutes = (draft.materials?.advancedMaterials ?? [])
    .filter((m) => m.integrationMode === 'optional_extra')
    .reduce((sum, m) => sum + Math.max(0, Number(m.estimatedMinutes) || 8), 0);

  const effectiveMinutes = coreActivities.length > 0 ? activitiesMinutes : coreStagesMinutes;
  const overloadMinutes = Math.max(0, effectiveMinutes - targetMinutes);

  return {
    targetMinutes,
    coreStagesMinutes,
    activitiesMinutes,
    parallelBranchMinutes,
    alternativeBranchMinutes,
    reserveMinutes: byKind.reserve,
    optionalBankMinutes,
    overloadMinutes,
    isOverloaded: overloadMinutes > 0,
    stageMismatches,
    parallelOverflows,
    byKind,
  };
}

/**
 * Computes downstream impact when a specific LearningOutcome (e.g. R1) changes.
 */
export function computeDependencyImpact(
  draft: LessonDraft,
  outcomeId: string
): DependencyImpactReport {
  const activities = ensureLearningActivities(draft);
  const affectedActivityIds = activities
    .filter((a) => a.outcomeIds.includes(outcomeId))
    .map((a) => a.id);
  const affectedEvidenceIds = (draft.learningEvidences ?? [])
    .filter((e) => e.outcomeIds.includes(outcomeId))
    .map((e) => e.id);
  const affectedCriterionIds = (draft.materials?.criteria ?? [])
    .filter((c) => (c.outcomeIds ?? []).includes(outcomeId))
    .map((c) => c.id);
  const affectedTaskIds = (draft.materials?.worksheetTasks ?? [])
    .filter(
      (t) =>
        (t.linkedOutcomeIds ?? []).includes(outcomeId) ||
        Boolean(t.activityId && affectedActivityIds.includes(t.activityId))
    )
    .map((t) => t.id);
  const affectedCheckpointIds = (draft.formativeCheckpoints ?? [])
    .filter((cp) => cp.outcomeIds.includes(outcomeId))
    .map((cp) => cp.id);
  const affectedBranchIds = (draft.adaptiveBranches ?? [])
    .filter((b) => (b.preservedOutcomeIds ?? []).includes(outcomeId))
    .map((b) => b.id);

  return {
    outcomeId,
    affectedActivityIds,
    affectedEvidenceIds,
    affectedCriterionIds,
    affectedTaskIds,
    affectedCheckpointIds,
    affectedBranchIds,
    totalAffected:
      affectedActivityIds.length +
      affectedEvidenceIds.length +
      affectedCriterionIds.length +
      affectedTaskIds.length +
      affectedCheckpointIds.length +
      affectedBranchIds.length,
  };
}

/**
 * Computes downstream impact when a specific LearningActivity is modified or deleted.
 */
export function computeActivityDependencyImpact(
  draft: LessonDraft,
  activityId: string
): ActivityDependencyImpactReport {
  const affectedTaskIds = (draft.materials?.worksheetTasks ?? [])
    .filter((t) => t.activityId === activityId)
    .map((t) => t.id);
  const affectedBranchIds = (draft.adaptiveBranches ?? [])
    .filter(
      (b) =>
        resolveBranchBaseActivityId(b) === activityId ||
        (b.alternativeActivityIds ?? []).includes(activityId) ||
        (b.parallelActivityIds ?? []).includes(activityId)
    )
    .map((b) => b.id);
  const affectedCheckpointIds = (draft.formativeCheckpoints ?? [])
    .filter((cp) => cp.activityId === activityId)
    .map((cp) => cp.id);
  const affectedMaterialIds = (draft.materials?.advancedMaterials ?? [])
    .filter((m) => m.targetActivityId === activityId)
    .map((m) => m.id);

  return {
    activityId,
    affectedTaskIds,
    affectedBranchIds,
    affectedCheckpointIds,
    affectedMaterialIds,
    totalAffected:
      affectedTaskIds.length +
      affectedBranchIds.length +
      affectedCheckpointIds.length +
      affectedMaterialIds.length,
  };
}
