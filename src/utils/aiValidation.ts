import type {
  ActivityBranchType,
  ActivityKind,
  AdaptiveBranch,
  AdvancedMaterialItem,
  AdvancedMaterialType,
  AiAuditVerdict,
  AiMethodologicalAudit,
  AssessmentCriterion,
  AuraExpertModeId,
  ContentScope,
  DidacticMaterials,
  EntryDiagnostic,
  EvidenceRecord,
  ExpertReview,
  ExpertReviewFinding,
  ExpertReviewFindingStatus,
  ExpertReviewProposal,
  ExpertReviewTarget,
  ExpertReviewVerdict,
  FgosCardExtras,
  FormativeCheckpoint,
  LearningActivity,
  LearningEvidence,
  LearningOutcome,
  LessonConcept,
  LessonGoals,
  LessonMethod,
  LessonRehearsalResult,
  LessonStage,
  PrimaryTechnologyId,
  SourceAllowedUsage,
  SourceMaterialType,
  SourceRecord,
  SourceVerificationStatus,
  StepId,
  SubjectContent,
  TechnologyRecommendation,
} from '../types/lesson';
import {
  AUDIT_14_DIRECTIONS,
  AURA_EXPERT_MODES,
  getExpertReviewTargetSpec,
  inferExpertModeForAuditDimension,
} from '../data/auraExpertModes';
import { PRIMARY_TECHNOLOGY_MODELS } from '../data/pedagogicalModels';

function asNonEmptyString(val: unknown, fallback = ''): string {
  return typeof val === 'string' ? val.trim() : fallback;
}

/**
 * Strictly extracts trimmed non-empty strings.
 * Rejects plain objects/arrays/booleans so malformed AI payloads NEVER turn into "[object Object]".
 */
function asStringArray(val: unknown): string[] {
  if (typeof val === 'string') {
    return val
      .split(/\r?\n|;/)
      .map((s) => s.replace(/^[-•*]\s*/, '').trim())
      .filter((s) => s.length > 0);
  }
  if (!Array.isArray(val)) return [];
  const result: string[] = [];
  for (const item of val) {
    if (typeof item === 'string') {
      const trimmed = item.trim();
      if (trimmed.length > 0) result.push(trimmed);
    }
  }
  return result;
}

function asPositiveInt(val: unknown, fallback: number, min = 1, max = 180): number {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n) || n < min) return fallback;
  return Math.min(max, n);
}

/**
 * Exact O(N) duration normalizer (explicit helper; NOT applied silently when preserveHonestDurations = true).
 */
export function normalizeStageDurationsToTarget(
  durations: number[],
  targetDuration: number
): number[] {
  const count = durations.length;
  if (count === 0) return [];
  const safeTarget = asPositiveInt(targetDuration, 45, 15, 180);
  const clean = durations.map((d) => asPositiveInt(d, 5, 1, 180));

  if (count >= safeTarget) {
    return clean.map(() => 1);
  }

  const rawSum = clean.reduce((acc, v) => acc + v, 0);
  if (rawSum === safeTarget) {
    return clean;
  }

  const distributable = safeTarget - count;
  const weights = clean.map((d) => Math.max(0.1, d));
  const weightSum = weights.reduce((acc, w) => acc + w, 0);

  const exactExtras = weights.map((w) => (w / weightSum) * distributable);
  const floors = exactExtras.map((v) => Math.floor(v));
  const remainder = distributable - floors.reduce((acc, v) => acc + v, 0);

  const order = exactExtras
    .map((v, idx) => ({ idx, frac: v - floors[idx], orig: clean[idx] }))
    .sort((a, b) => b.frac - a.frac || b.orig - a.orig || a.idx - b.idx);

  for (let i = 0; i < remainder && i < order.length; i++) {
    floors[order[i].idx] += 1;
  }

  return floors.map((extra) => 1 + extra);
}

export function validateContentScopeResponse(raw: unknown): ContentScope {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Некорректный формат предварительных границ содержания от ИИ.');
  }
  const obj = raw as Record<string, unknown>;
  const includedConcepts = asStringArray(obj.includedConcepts);
  const includedFactsOrDates = asStringArray(obj.includedFactsOrDates);
  const includedPersonalities = asStringArray(obj.includedPersonalities);
  const excludedOutOfScope = asStringArray(obj.excludedOutOfScope);
  const scopeNotes = asNonEmptyString(obj.scopeNotes);

  if (includedConcepts.length === 0 && includedFactsOrDates.length === 0) {
    throw new Error(
      'ИИ не выделил ключевые понятия или факты для границ содержания урока. Повторите запрос.'
    );
  }

  return {
    includedConcepts,
    includedFactsOrDates,
    includedPersonalities,
    excludedOutOfScope,
    scopeNotes,
  };
}

export function validateGoalsResponse(raw: unknown): {
  concept: LessonConcept;
  goals: LessonGoals;
} {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Некорректный формат ответа ИИ для целей урока.');
  }
  const obj = raw as Record<string, unknown>;
  const c = (obj.concept ?? {}) as Record<string, unknown>;
  const g = (obj.goals ?? {}) as Record<string, unknown>;

  const mainGoal = asNonEmptyString(g.mainGoal);
  const subjectResults = asStringArray(g.subjectResults);
  if (!mainGoal || subjectResults.length === 0) {
    throw new Error('Ответ ИИ не содержит главной цели или предметных результатов.');
  }

  return {
    concept: {
      lessonMetaphor: asNonEmptyString(c.lessonMetaphor),
      mainConflict: asNonEmptyString(c.mainConflict),
      problemQuestion: asNonEmptyString(c.problemQuestion),
      bigIdea: asNonEmptyString(c.bigIdea),
    },
    goals: {
      mainGoal,
      educationalTask: asNonEmptyString(g.educationalTask),
      developmentalTask: asNonEmptyString(g.developmentalTask),
      upbringingTask: asNonEmptyString(g.upbringingTask),
      subjectResults,
      cognitiveUud: asStringArray(g.cognitiveUud),
      regulatoryUud: asStringArray(g.regulatoryUud),
      communicativeUud: asStringArray(g.communicativeUud),
      personalResults: asStringArray(g.personalResults),
    },
  };
}

export function validateBackwardDesignResponse(raw: unknown): {
  entryDiagnostic: EntryDiagnostic;
  learningEvidences: LearningEvidence[];
  criteria: AssessmentCriterion[];
  formativeCheckpoints: FormativeCheckpoint[];
} {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Некорректный формат ответа обратного дизайна от ИИ.');
  }
  const obj = raw as Record<string, unknown>;

  const rawDiag = (obj.entryDiagnostic ?? {}) as Record<string, unknown>;
  const diagPrompt = asNonEmptyString(rawDiag.prompt);
  if (!diagPrompt) {
    throw new Error('ИИ не вернул задание для исходной (входной) диагностики.');
  }
  const entryDiagnostic: EntryDiagnostic = {
    id: asNonEmptyString(rawDiag.id, `diag-${Date.now()}`),
    outcomeIds: asStringArray(rawDiag.outcomeIds),
    prompt: diagPrompt,
    expectedSignals: asNonEmptyString(rawDiag.expectedSignals),
    minutes: asPositiveInt(rawDiag.minutes, 3, 1, 15),
    remediationHint: asNonEmptyString(rawDiag.remediationHint),
  };

  const learningEvidences: LearningEvidence[] = (
    Array.isArray(obj.learningEvidences) ? obj.learningEvidences : []
  )
    .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object' && !Array.isArray(e)))
    .map((e, idx) => ({
      id: asNonEmptyString(e.id, `E${idx + 1}`),
      outcomeIds: asStringArray(e.outcomeIds),
      productTitle: asNonEmptyString(e.productTitle),
      cognitiveAction: asNonEmptyString(e.cognitiveAction),
      description: asNonEmptyString(e.description),
    }))
    .filter((e) => e.productTitle.length > 0);

  const criteria: AssessmentCriterion[] = (
    Array.isArray(obj.criteria) ? obj.criteria : []
  )
    .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object' && !Array.isArray(c)))
    .map((c, idx) => ({
      id: asNonEmptyString(c.id, `C${idx + 1}`),
      criterion: asNonEmptyString(c.criterion),
      assessedProduct: asNonEmptyString(c.assessedProduct),
      outcomeIds: asStringArray(c.outcomeIds),
      evidenceId: asNonEmptyString(c.evidenceId) || undefined,
      levelHigh: asNonEmptyString(c.levelHigh),
      levelMedium: asNonEmptyString(c.levelMedium),
      levelLow: asNonEmptyString(c.levelLow),
      levelZero: asNonEmptyString(c.levelZero),
      maxPoints: asPositiveInt(c.maxPoints, 3, 1, 20),
    }))
    .filter((c) => c.criterion.length > 0 && c.levelHigh.length > 0);

  if (criteria.length === 0) {
    throw new Error('ИИ не вернул содержательные критерии оценивания с дескрипторами.');
  }

  const formativeCheckpoints: FormativeCheckpoint[] = (
    Array.isArray(obj.formativeCheckpoints) ? obj.formativeCheckpoints : []
  )
    .filter((cp): cp is Record<string, unknown> => Boolean(cp && typeof cp === 'object' && !Array.isArray(cp)))
    .map((cp, idx) => ({
      id: asNonEmptyString(cp.id, `CP${idx + 1}`),
      outcomeIds: asStringArray(cp.outcomeIds),
      checkMethod: asNonEmptyString(cp.checkMethod),
      successIndicator: asNonEmptyString(cp.successIndicator),
      adjustmentTrigger: asNonEmptyString(cp.adjustmentTrigger),
    }))
    .filter((cp) => cp.checkMethod.length > 0);

  return {
    entryDiagnostic,
    learningEvidences,
    criteria,
    formativeCheckpoints,
  };
}

export function validateSubjectContentResponse(raw: unknown): SubjectContent {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Некорректный формат предметного ядра от ИИ.');
  }
  const outer = raw as Record<string, unknown>;
  const innerCandidate =
    outer.subjectContent && typeof outer.subjectContent === 'object'
      ? (outer.subjectContent as Record<string, unknown>)
      : outer.data && typeof outer.data === 'object'
      ? (outer.data as Record<string, unknown>)
      : outer;

  const keyConcepts = asStringArray(
    innerCandidate.keyConcepts ?? innerCandidate.key_concepts ?? innerCandidate.concepts
  );
  const keyPersonalities = asStringArray(
    innerCandidate.keyPersonalities ?? innerCandidate.key_personalities ?? innerCandidate.personalities
  );
  const keyDates = asStringArray(
    innerCandidate.keyDates ?? innerCandidate.key_dates ?? innerCandidate.dates
  );
  const lessonPlanOutline = asStringArray(
    innerCandidate.lessonPlanOutline ??
      innerCandidate.lesson_plan_outline ??
      innerCandidate.planOutline ??
      innerCandidate.outline
  );
  const validatorNotes = asStringArray(
    innerCandidate.validatorNotes ?? innerCandidate.validator_notes ?? innerCandidate.notes
  );

  if (keyConcepts.length === 0 || lessonPlanOutline.length === 0) {
    throw new Error(
      'ИИ вернул неполное предметное ядро (отсутствуют ключевые понятия или пункты плана). Повторите генерацию.'
    );
  }

  const evidenceRecords = Array.isArray(innerCandidate.evidenceRecords)
    ? validateEvidenceRecordsResponse({ evidenceRecords: innerCandidate.evidenceRecords })
    : [];

  return {
    keyConcepts,
    keyPersonalities,
    keyDates,
    lessonPlanOutline,
    validatorNotes,
    ...(evidenceRecords.length > 0 ? { evidenceRecords } : {}),
  };
}

const ALLOWED_VERIFICATION_STATUSES = new Set<SourceVerificationStatus>([
  'supported',
  'partially_supported',
  'unverified',
  'contradicted',
  'disputed',
]);

/**
 * Strictly validates EvidenceRecord[] enforcing Clarification #4:
 * A Grounding URL alone NEVER grants status 'supported' — matchedFragmentVerified === true
 * AND a substantive sourceExcerpt (>= 12 chars) are mandatory for 'supported'.
 */
export function validateEvidenceRecordsResponse(raw: unknown): EvidenceRecord[] {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Некорректный формат реестра доказательств от ИИ.');
  }
  const obj = raw as Record<string, unknown>;
  const list = Array.isArray(obj.evidenceRecords)
    ? obj.evidenceRecords
    : Array.isArray(raw)
    ? raw
    : [];

  const now = new Date().toISOString();
  return list
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && !Array.isArray(item)))
    .map((item, idx) => {
      const claim = asNonEmptyString(item.claim);
      const sourceExcerpt = asNonEmptyString(item.sourceExcerpt);
      const matchedFragmentVerified =
        item.matchedFragmentVerified === true && sourceExcerpt.length >= 12;

      const rawStatus = asNonEmptyString(item.verificationStatus, 'unverified');
      let verificationStatus: SourceVerificationStatus = ALLOWED_VERIFICATION_STATUSES.has(
        rawStatus as SourceVerificationStatus
      )
        ? (rawStatus as SourceVerificationStatus)
        : 'unverified';

      // CRITICAL INVARIANT (Clarification #4): Never allow 'supported' without verified fragment match
      if (verificationStatus === 'supported' && !matchedFragmentVerified) {
        verificationStatus = sourceExcerpt.length > 0 ? 'partially_supported' : 'unverified';
      }

      return {
        id: asNonEmptyString(item.id, `ev-${Date.now()}-${idx + 1}`),
        claim,
        sourceId: asNonEmptyString(item.sourceId, `src-${idx + 1}`),
        sourceAttribution: asNonEmptyString(item.sourceAttribution, 'Источник требует уточнения'),
        sourceExcerpt,
        pageOrSection: asNonEmptyString(item.pageOrSection) || undefined,
        url: asNonEmptyString(item.url) || undefined,
        matchedFragmentVerified,
        verificationStatus,
        checkedAt: asNonEmptyString(item.checkedAt, now),
      };
    })
    .filter((r) => r.claim.length > 0);
}

const ALLOWED_ACTIVITY_KINDS = new Set<ActivityKind>([
  'organization',
  'instruction',
  'diagnostic',
  'source_study',
  'discussion',
  'practice',
  'feedback',
  'reflection',
  'reserve',
]);

const ALLOWED_BRANCH_TYPES = new Set<ActivityBranchType>([
  'core',
  'remedial',
  'extension',
  'time_compressed',
  'alternative',
  'parallel',
]);

/**
 * Validates lesson plan response WITHOUT masking missing titles/activities with fake placeholders (P0 fix).
 * Supports honest duration preservation (pass preserveHonestDurations: true to expose overload instead of hiding it).
 */
export function validateContentPlanResponse(
  raw: unknown,
  targetDuration: number,
  options?: { preserveHonestDurations?: boolean }
): {
  methods: LessonMethod[];
  stages: LessonStage[];
  learningActivities: LearningActivity[];
  adaptiveBranches: AdaptiveBranch[];
} {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Некорректный формат плана урока от ИИ.');
  }
  const obj = raw as Record<string, unknown>;
  const rawStages = Array.isArray(obj.stages) ? obj.stages : [];

  const validStageObjects = rawStages.filter((s): s is Record<string, unknown> =>
    Boolean(s && typeof s === 'object' && !Array.isArray(s))
  );
  if (validStageObjects.length === 0) {
    throw new Error('ИИ не вернул корректные этапы урока.');
  }

  const rawMethods = Array.isArray(obj.methods) ? obj.methods : [];
  const methods: LessonMethod[] = rawMethods
    .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object' && !Array.isArray(m)))
    .map((m, idx) => ({
      id: asNonEmptyString(m.id, `ai-m-${Date.now()}-${idx + 1}`),
      name: asNonEmptyString(m.name),
      technologyId: asNonEmptyString(m.technologyId, 'general'),
      technologyName: asNonEmptyString(m.technologyName),
      stageHint: asNonEmptyString(m.stageHint),
      description: asNonEmptyString(m.description),
      selected: m.selected !== false,
    }))
    .filter((m) => m.name.length > 0);

  // P0 fix: do NOT silently fabricate titles or workForm when stage title/activities are missing
  const stages: LessonStage[] = validStageObjects
    .map((s, idx) => ({
      id: asNonEmptyString(s.id, `ai-st-${Date.now()}-${idx + 1}`),
      title: asNonEmptyString(s.title),
      stageGoal: asNonEmptyString(s.stageGoal),
      durationMinutes: asPositiveInt(s.durationMinutes, 5, 1, 180),
      methodUsed: asNonEmptyString(s.methodUsed),
      workForm: asNonEmptyString(s.workForm),
      teacherActivity: asNonEmptyString(s.teacherActivity),
      studentActivity: asNonEmptyString(s.studentActivity),
      uudFormed: asNonEmptyString(s.uudFormed),
      expectedOutcome: asNonEmptyString(s.expectedOutcome),
      linkedOutcomeIds: asStringArray(s.linkedOutcomeIds),
    }))
    .filter((s) => s.title.length > 0);

  if (stages.length === 0) {
    throw new Error('ИИ вернул этапы без названий — генерация отклонена строгим валидатором.');
  }

  if (!options?.preserveHonestDurations) {
    const normalizedDurations = normalizeStageDurationsToTarget(
      stages.map((s) => s.durationMinutes),
      targetDuration
    );
    stages.forEach((st, i) => {
      st.durationMinutes = normalizedDurations[i];
    });
  }

  const stageIdSet = new Set(stages.map((s) => s.id));
  const rawActivities = Array.isArray(obj.learningActivities) ? obj.learningActivities : [];
  const learningActivities: LearningActivity[] = rawActivities
    .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object' && !Array.isArray(a)))
    .map((a, idx) => {
      const stageId = asNonEmptyString(a.stageId);
      const rawKind = asNonEmptyString(a.kind, 'practice');
      const rawBranch = asNonEmptyString(a.branchType, 'core');
      return {
        id: asNonEmptyString(a.id, `act-${Date.now()}-${idx + 1}`),
        stageId: stageIdSet.has(stageId) ? stageId : stages[Math.min(idx, stages.length - 1)].id,
        order: asPositiveInt(a.order, idx + 1, 1, 99),
        title: asNonEmptyString(a.title),
        kind: (ALLOWED_ACTIVITY_KINDS.has(rawKind as ActivityKind)
          ? rawKind
          : 'practice') as ActivityKind,
        minutes: asPositiveInt(a.minutes, 3, 1, 120),
        teacherAction: asNonEmptyString(a.teacherAction),
        studentCognitiveAction: asNonEmptyString(a.studentCognitiveAction),
        workForm: asNonEmptyString(a.workForm),
        outcomeIds: asStringArray(a.outcomeIds),
        evidenceIds: asStringArray(a.evidenceIds),
        criterionIds: asStringArray(a.criterionIds),
        sourceIds: asStringArray(a.sourceIds),
        resourceIds: asStringArray(a.resourceIds),
        branchType: (ALLOWED_BRANCH_TYPES.has(rawBranch as ActivityBranchType)
          ? rawBranch
          : 'core') as ActivityBranchType,
      };
    })
    .filter((a) => a.title.length > 0);

  const allowedTriggers = new Set([
    'struggling',
    'fast_finishers',
    'time_shortage',
    'role_differentiation',
    'alternative_path',
  ]);
  const allowedModes = new Set([
    'alternative',
    'parallel',
    'remedial',
    'extension',
    'time_compression',
  ]);
  const allowedAxes = new Set([
    'difficulty',
    'pace',
    'role',
    'alternative_activity',
    'time_budget',
  ]);

  const adaptiveBranches: AdaptiveBranch[] = (
    Array.isArray(obj.adaptiveBranches) ? obj.adaptiveBranches : []
  )
    .filter((b): b is Record<string, unknown> => Boolean(b && typeof b === 'object' && !Array.isArray(b)))
    .map((b, idx) => {
      const rawTrigger = asNonEmptyString(b.triggerCondition, 'struggling');
      const triggerCondition = (
        allowedTriggers.has(rawTrigger) ? rawTrigger : 'struggling'
      ) as AdaptiveBranch['triggerCondition'];

      const defaultMode: AdaptiveBranch['branchMode'] =
        triggerCondition === 'fast_finishers'
          ? 'extension'
          : triggerCondition === 'time_shortage'
          ? 'time_compression'
          : triggerCondition === 'role_differentiation'
          ? 'parallel'
          : triggerCondition === 'alternative_path'
          ? 'alternative'
          : 'remedial';

      const defaultAxis: AdaptiveBranch['differentiationAxis'] =
        triggerCondition === 'fast_finishers'
          ? 'pace'
          : triggerCondition === 'time_shortage'
          ? 'time_budget'
          : triggerCondition === 'role_differentiation'
          ? 'role'
          : triggerCondition === 'alternative_path'
          ? 'alternative_activity'
          : 'difficulty';

      const rawMode = asNonEmptyString(b.branchMode, defaultMode);
      const rawAxis = asNonEmptyString(b.differentiationAxis, defaultAxis);
      const baseActivityId =
        asNonEmptyString(b.baseActivityId) || asNonEmptyString(b.targetActivityId) || null;

      return {
        id: asNonEmptyString(b.id, `branch-${idx + 1}`),
        branchMode: (allowedModes.has(rawMode) ? rawMode : defaultMode) as AdaptiveBranch['branchMode'],
        differentiationAxis: (
          allowedAxes.has(rawAxis) ? rawAxis : defaultAxis
        ) as AdaptiveBranch['differentiationAxis'],
        triggerCondition,
        targetStageId: asNonEmptyString(b.targetStageId) || undefined,
        baseActivityId,
        targetActivityId: baseActivityId ?? undefined,
        alternativeActivityIds: asStringArray(b.alternativeActivityIds),
        parallelActivityIds: asStringArray(b.parallelActivityIds),
        roleTag: asNonEmptyString(b.roleTag) || undefined,
        adaptationPlan: asNonEmptyString(b.adaptationPlan),
        preservedOutcomeIds: asStringArray(b.preservedOutcomeIds),
      };
    })
    .filter((b) => b.adaptationPlan.length > 0);

  return { methods, stages, learningActivities, adaptiveBranches };
}

const ALLOWED_MATERIAL_TYPES = new Set<SourceMaterialType>([
  'authentic_document',
  'adapted_document',
  'scholarly_interpretation',
  'literary_reconstruction',
]);

const ALLOWED_USAGES = new Set<SourceAllowedUsage>([
  'factual_evidence',
  'context',
  'motivation',
  'role_simulation',
]);

function parseSourceRecord(raw: unknown, idx: number): SourceRecord | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const s = raw as Record<string, unknown>;
  const rawType = asNonEmptyString(s.materialType, 'adapted_document');
  const materialType = (
    ALLOWED_MATERIAL_TYPES.has(rawType as SourceMaterialType) ? rawType : 'adapted_document'
  ) as SourceMaterialType;

  // IMPORTANT: LLM self-claiming "supported" is NEVER blindly trusted unless attribution + excerpt exist
  const attribution = asNonEmptyString(s.attribution);
  const excerpt = asNonEmptyString(s.excerpt);
  const rawVer = asNonEmptyString(s.verificationStatus, 'unverified');
  let verificationStatus = (
    ALLOWED_VERIFICATION_STATUSES.has(rawVer as SourceVerificationStatus) ? rawVer : 'unverified'
  ) as SourceVerificationStatus;
  if (verificationStatus === 'supported' && (!attribution || excerpt.length < 12)) {
    verificationStatus = 'unverified';
  }

  const rawUsage = asNonEmptyString(s.allowedUsage, 'context');
  let allowedUsage = (
    ALLOWED_USAGES.has(rawUsage as SourceAllowedUsage) ? rawUsage : 'context'
  ) as SourceAllowedUsage;

  // Enforce Source Authenticity Policy: reconstructions cannot be silently tagged as factual_evidence
  if (materialType === 'literary_reconstruction' && allowedUsage === 'factual_evidence') {
    allowedUsage = 'motivation';
  }

  return {
    id: asNonEmptyString(s.id, `src-${Date.now()}-${idx + 1}`),
    title: asNonEmptyString(s.title, attribution || `Источник ${idx + 1}`),
    materialType,
    verificationStatus,
    allowedUsage,
    attribution,
    excerpt,
    url: asNonEmptyString(s.url) || undefined,
  };
}

export function validateMaterialsResponse(
  raw: unknown
): Omit<DidacticMaterials, 'advancedMaterials'> {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Некорректный формат дидактических материалов от ИИ.');
  }
  const obj = raw as Record<string, unknown>;
  const allowedLevels = new Set(['Базовый', 'Повышенный', 'Инклюзивная адаптация']);

  const worksheetTasks = (Array.isArray(obj.worksheetTasks) ? obj.worksheetTasks : [])
    .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object' && !Array.isArray(t)))
    .map((t, idx) => {
      const rawLevel = asNonEmptyString(t.level, 'Базовый');
      const level = (
        allowedLevels.has(rawLevel) ? rawLevel : 'Базовый'
      ) as DidacticMaterials['worksheetTasks'][number]['level'];
      const sourceMaterial = asNonEmptyString(t.sourceMaterial);
      const studentResponseFormat = asNonEmptyString(t.studentResponseFormat);
      const sourceRecord = parseSourceRecord(t.sourceRecord, idx);
      const cognitiveAction = asNonEmptyString(t.cognitiveAction);
      const linkedOutcomeIds = asStringArray(t.linkedOutcomeIds);
      const linkedCriterionIds = asStringArray(t.linkedCriterionIds);
      const activityId = asNonEmptyString(t.activityId) || null;
      const sourceId = asNonEmptyString(t.sourceId) || sourceRecord?.id || null;
      return {
        id: asNonEmptyString(t.id, `task-${Date.now()}-${idx + 1}`),
        level,
        title: asNonEmptyString(t.title),
        activityId,
        sourceId,
        ...(sourceMaterial ? { sourceMaterial } : {}),
        ...(sourceRecord ? { sourceRecord } : {}),
        instruction: asNonEmptyString(t.instruction),
        ...(studentResponseFormat ? { studentResponseFormat } : {}),
        answerHint: asNonEmptyString(t.answerHint),
        ...(cognitiveAction ? { cognitiveAction } : {}),
        ...(linkedOutcomeIds.length > 0 ? { linkedOutcomeIds } : {}),
        ...(linkedCriterionIds.length > 0 ? { linkedCriterionIds } : {}),
      };
    })
    .filter((t) => t.title.length > 0 && t.instruction.length > 0);

  const glossary = (Array.isArray(obj.glossary) ? obj.glossary : [])
    .filter((g): g is Record<string, unknown> => Boolean(g && typeof g === 'object' && !Array.isArray(g)))
    .map((g) => ({
      term: asNonEmptyString(g.term),
      definition: asNonEmptyString(g.definition),
    }))
    .filter((g) => g.term.length > 0 && g.definition.length > 0);

  const miniQuiz = (Array.isArray(obj.miniQuiz) ? obj.miniQuiz : [])
    .filter((q): q is Record<string, unknown> => Boolean(q && typeof q === 'object' && !Array.isArray(q)))
    .map((q, idx) => ({
      id: asNonEmptyString(q.id, `quiz-${Date.now()}-${idx + 1}`),
      question: asNonEmptyString(q.question),
      options: asStringArray(q.options),
      correctAnswer: asNonEmptyString(q.correctAnswer),
    }))
    .filter((q) => q.question.length > 0 && q.options.length >= 2);

  const criteria = (Array.isArray(obj.criteria) ? obj.criteria : [])
    .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object' && !Array.isArray(c)))
    .map((c, idx) => ({
      id: asNonEmptyString(c.id, `crit-${Date.now()}-${idx + 1}`),
      criterion: asNonEmptyString(c.criterion),
      assessedProduct: asNonEmptyString(c.assessedProduct) || undefined,
      outcomeIds: asStringArray(c.outcomeIds),
      evidenceId: asNonEmptyString(c.evidenceId) || undefined,
      levelHigh: asNonEmptyString(c.levelHigh),
      levelMedium: asNonEmptyString(c.levelMedium),
      levelLow: asNonEmptyString(c.levelLow),
      levelZero: asNonEmptyString(c.levelZero) || undefined,
      maxPoints: asPositiveInt(c.maxPoints, 3, 1, 20),
    }))
    .filter((c) => c.criterion.length > 0);

  const hasSubstantiveTasks = worksheetTasks.length > 0;
  const hasSubstantiveCriteria = criteria.length > 0;
  if (!hasSubstantiveTasks && !hasSubstantiveCriteria) {
    throw new Error(
      'ИИ вернул пустой комплект дидактических материалов (нет заданий с инструкциями и критериев оценивания). Повторите генерацию.'
    );
  }

  const refObj = (obj.reflection ?? {}) as Record<string, unknown>;

  return {
    worksheetTasks,
    groupActivityTitle: asNonEmptyString(obj.groupActivityTitle),
    groupActivityDescription: asNonEmptyString(obj.groupActivityDescription),
    glossary,
    miniQuiz,
    homeworkBasic: asNonEmptyString(obj.homeworkBasic),
    homeworkCreative: asNonEmptyString(obj.homeworkCreative),
    criteria,
    reflection: {
      techniqueName: asNonEmptyString(refObj.techniqueName),
      format: asNonEmptyString(refObj.format),
      prompts: asStringArray(refObj.prompts),
      teacherNote: asNonEmptyString(refObj.teacherNote),
    },
  };
}

export function validateAdvancedMaterialResponse(
  raw: unknown,
  materialType: AdvancedMaterialType
): AdvancedMaterialItem {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Некорректный формат дидактического инструмента от ИИ.');
  }
  const obj = raw as Record<string, unknown>;
  const sections = (Array.isArray(obj.sections) ? obj.sections : [])
    .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object' && !Array.isArray(s)))
    .map((s) => ({
      heading: asNonEmptyString(s.heading),
      items: asStringArray(s.items),
    }))
    .filter((s) => s.heading.length > 0 && s.items.length > 0);

  const title = asNonEmptyString(obj.title);
  if (!title) {
    throw new Error('ИИ вернул дидактический инструмент без названия.');
  }

  const integrationMode =
    obj.integrationMode === 'in_lesson' ? 'in_lesson' : 'optional_extra';

  const fqRaw =
    obj.frayerQuadrants && typeof obj.frayerQuadrants === 'object'
      ? (obj.frayerQuadrants as Record<string, unknown>)
      : null;
  const frayerQuadrants = fqRaw
    ? {
        term: asNonEmptyString(fqRaw.term, title),
        definition: asNonEmptyString(fqRaw.definition),
        characteristics: asStringArray(fqRaw.characteristics),
        examples: asStringArray(fqRaw.examples),
        nonExamples: asStringArray(fqRaw.nonExamples),
      }
    : undefined;

  const fbRaw =
    obj.fishboneData && typeof obj.fishboneData === 'object'
      ? (obj.fishboneData as Record<string, unknown>)
      : null;
  const fishboneData = fbRaw
    ? {
        problem: asNonEmptyString(fbRaw.problem),
        causes: asStringArray(fbRaw.causes),
        facts: asStringArray(fbRaw.facts),
        openStudentPrompt: asNonEmptyString(fbRaw.openStudentPrompt),
        teacherModelConclusion: asNonEmptyString(fbRaw.teacherModelConclusion),
      }
    : undefined;

  const tzRaw =
    obj.trizData && typeof obj.trizData === 'object'
      ? (obj.trizData as Record<string, unknown>)
      : null;
  const trizData = tzRaw
    ? {
        contradiction: asNonEmptyString(tzRaw.contradiction),
        ikr: asNonEmptyString(tzRaw.ikr),
        resources: asStringArray(tzRaw.resources),
        resolutionPrinciple: asNonEmptyString(tzRaw.resolutionPrinciple),
      }
    : undefined;

  return {
    id: `adv-${Date.now()}`,
    type: materialType,
    title,
    summary: asNonEmptyString(obj.summary),
    sections,
    teacherGuide: asNonEmptyString(obj.teacherGuide),
    integrationMode,
    targetStageId: asNonEmptyString(obj.targetStageId) || null,
    targetActivityId: asNonEmptyString(obj.targetActivityId) || null,
    targetStageTitle: asNonEmptyString(obj.targetStageTitle) || undefined,
    estimatedMinutes: asPositiveInt(obj.estimatedMinutes, 8, 2, 45),
    studentPromptOnly: asNonEmptyString(obj.studentPromptOnly) || undefined,
    teacherAnswerKey: asNonEmptyString(obj.teacherAnswerKey) || undefined,
    ...(frayerQuadrants ? { frayerQuadrants } : {}),
    ...(fishboneData ? { fishboneData } : {}),
    ...(trizData ? { trizData } : {}),
  };
}

export function validateTechnologyRecommendationResponse(
  raw: unknown
): TechnologyRecommendation {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Некорректный формат рекомендации технологий от ИИ.');
  }
  const obj = raw as Record<string, unknown>;
  const validPrimaryIds = new Set<string>(PRIMARY_TECHNOLOGY_MODELS.map((m) => m.id));
  const rawPrimary = asNonEmptyString(obj.recommendedPrimaryId);
  if (!validPrimaryIds.has(rawPrimary)) {
    throw new Error('ИИ вернул неизвестный идентификатор ведущей технологии.');
  }

  const excludedWithReason = (
    Array.isArray(obj.excludedWithReason) ? obj.excludedWithReason : []
  )
    .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
    .map((e) => ({
      technologyName: asNonEmptyString(e.technologyName),
      reason: asNonEmptyString(e.reason),
    }))
    .filter((e) => e.technologyName.length > 0 && e.reason.length > 0);

  return {
    recommendedPrimaryId: rawPrimary as PrimaryTechnologyId,
    recommendedSupportingIds: asStringArray(obj.recommendedSupportingIds),
    excludedWithReason,
    rationale: asNonEmptyString(obj.rationale),
  };
}

export function validateRehearsalResponse(raw: unknown): LessonRehearsalResult {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Некорректный формат симуляции «Репетиция урока» от ИИ.');
  }
  const obj = raw as Record<string, unknown>;
  const allowedIds = new Set([
    'fast_grasp',
    'struggling',
    'alternative_hypothesis',
    'time_shortage',
  ]);
  const scenarios = (Array.isArray(obj.scenarios) ? obj.scenarios : [])
    .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
    .map((s) => ({
      id: (allowedIds.has(asNonEmptyString(s.id))
        ? asNonEmptyString(s.id)
        : 'struggling') as LessonRehearsalResult['scenarios'][number]['id'],
      title: asNonEmptyString(s.title),
      studentReaction: asNonEmptyString(s.studentReaction),
      teacherResponse: asNonEmptyString(s.teacherResponse),
      guidingQuestions: asStringArray(s.guidingQuestions),
      scaffoldOrExtension: asNonEmptyString(s.scaffoldOrExtension),
    }))
    .filter((s) => s.title.length > 0 && s.teacherResponse.length > 0);

  if (scenarios.length === 0) {
    throw new Error('ИИ не вернул сценарии репетиции урока.');
  }

  return {
    generatedAt: new Date().toISOString(),
    scenarios,
    commonMisconceptions: asStringArray(obj.commonMisconceptions),
    timingRiskNote: asNonEmptyString(obj.timingRiskNote),
  };
}

export function validateFgosExtrasResponse(raw: unknown): FgosCardExtras {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Некорректный формат паспорта ФГОС от ИИ.');
  }
  const obj = raw as Record<string, unknown>;
  return {
    lessonType: asNonEmptyString(obj.lessonType, 'Урок открытия нового знания'),
    equipment: asStringArray(obj.equipment),
    digitalResources: asStringArray(obj.digitalResources),
    interdisciplinaryLinks: asNonEmptyString(obj.interdisciplinaryLinks),
    methodologicalSummary: asNonEmptyString(obj.methodologicalSummary),
  };
}

const CANONICAL_AUDIT_IDS = new Set(AUDIT_14_DIRECTIONS.map((d) => d.id));
const CANONICAL_AUDIT_BY_ID = new Map(AUDIT_14_DIRECTIONS.map((d) => [d.id, d]));

export function validateAiAuditResponse(
  raw: unknown,
  sourceHash: string
): AiMethodologicalAudit {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Некорректный формат методической экспертизы от ИИ.');
  }
  const obj = raw as Record<string, unknown>;
  const allowedVerdicts = new Set<AiAuditVerdict>([
    'strong',
    'needs_work',
    'critical',
    'insufficient_data',
  ]);
  const normalizeVerdict = (v: unknown): AiAuditVerdict =>
    typeof v === 'string' && allowedVerdicts.has(v as AiAuditVerdict)
      ? (v as AiAuditVerdict)
      : 'needs_work';

  const normalizeStep = (v: unknown, fallback: StepId = 4): StepId => {
    const n = Number(v);
    if (n >= 1 && n <= 6) return Math.round(n) as StepId;
    return fallback;
  };

  const allowedExpertModes = new Set<AuraExpertModeId>(AURA_EXPERT_MODES.map((m) => m.id));
  const normalizeExpertMode = (v: unknown, dimId: string): AuraExpertModeId =>
    typeof v === 'string' && allowedExpertModes.has(v as AuraExpertModeId)
      ? (v as AuraExpertModeId)
      : inferExpertModeForAuditDimension(dimId);

  const rawDimensions = (Array.isArray(obj.dimensions) ? obj.dimensions : [])
    .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === 'object' && !Array.isArray(d)))
    .map((d) => {
      const id = asNonEmptyString(d.id);
      const spec = CANONICAL_AUDIT_BY_ID.get(id);
      return {
        id,
        title: asNonEmptyString(d.title, spec?.title ?? ''),
        expertMode: normalizeExpertMode(d.expertMode, id),
        verdict: normalizeVerdict(d.verdict),
        analysis: asNonEmptyString(d.analysis),
        concreteFix: asNonEmptyString(d.concreteFix),
        targetStep: normalizeStep(d.targetStep, spec?.defaultTargetStep ?? 4),
      };
    })
    .filter((d) => d.id.length > 0 && d.analysis.length > 0);

  const byId = new Map<string, (typeof rawDimensions)[number]>();
  for (const dim of rawDimensions) {
    if (CANONICAL_AUDIT_IDS.has(dim.id) && !byId.has(dim.id)) {
      byId.set(dim.id, dim);
    }
  }

  const missingIds = AUDIT_14_DIRECTIONS.filter((d) => !byId.has(d.id)).map((d) => d.id);
  if (missingIds.length > 0) {
    throw new Error(
      `ИИ вернул неполный методический разбор: отсутствуют обязательные критерии (${missingIds.length} из 14). Повторите экспертизу.`
    );
  }

  const dimensions = AUDIT_14_DIRECTIONS.map((dir) => byId.get(dir.id)!);

  let overallVerdict = normalizeVerdict(obj.overallVerdict);
  const hasCritical = dimensions.some((d) => d.verdict === 'critical');
  const hasNeedsWork = dimensions.some((d) => d.verdict === 'needs_work');
  const hasInsufficient = dimensions.some((d) => d.verdict === 'insufficient_data');

  if (hasCritical) {
    overallVerdict = 'critical';
  } else if (hasNeedsWork && (overallVerdict === 'strong' || overallVerdict === 'insufficient_data')) {
    overallVerdict = 'needs_work';
  } else if (hasInsufficient && overallVerdict === 'strong') {
    overallVerdict = 'insufficient_data';
  }

  return {
    generatedAt: new Date().toISOString(),
    sourceHash,
    overallVerdict,
    executiveSummary: asNonEmptyString(obj.executiveSummary),
    strengths: asStringArray(obj.strengths),
    criticalRisks: asStringArray(obj.criticalRisks),
    dimensions,
  };
}

export function validateStageReviewResponse(
  raw: unknown,
  target: ExpertReviewTarget,
  sourceHash: string
): ExpertReview {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Некорректный формат поэтапной экспертизы от ИИ.');
  }
  const obj = raw as Record<string, unknown>;
  const spec = getExpertReviewTargetSpec(target);

  const allowedVerdicts = new Set<ExpertReviewVerdict>([
    'approved',
    'recommendations',
    'contradictions',
    'insufficient_data',
  ]);
  const allowedStatuses = new Set<ExpertReviewFindingStatus>([
    'ok',
    'recommendation',
    'contradiction',
    'insufficient_data',
  ]);

  const findings: ExpertReviewFinding[] = (Array.isArray(obj.findings) ? obj.findings : [])
    .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object' && !Array.isArray(f)))
    .map((f, idx) => {
      const rawStatus = asNonEmptyString(f.status, 'recommendation');
      const status: ExpertReviewFindingStatus = allowedStatuses.has(
        rawStatus as ExpertReviewFindingStatus
      )
        ? (rawStatus as ExpertReviewFindingStatus)
        : 'recommendation';
      const suggestion = asNonEmptyString(f.suggestion);
      return {
        id: asNonEmptyString(f.id, `f-${target}-${idx + 1}`),
        criterion: asNonEmptyString(f.criterion, `Критерий ${idx + 1}`),
        status,
        comment: asNonEmptyString(f.comment),
        ...(suggestion ? { suggestion } : {}),
      };
    })
    .filter((f) => f.comment.length > 0);

  if (findings.length === 0) {
    throw new Error('ИИ не вернул замечаний или выводов по выбранному блоку.');
  }

  let verdict: ExpertReviewVerdict =
    typeof obj.verdict === 'string' && allowedVerdicts.has(obj.verdict as ExpertReviewVerdict)
      ? (obj.verdict as ExpertReviewVerdict)
      : 'recommendations';

  const hasContradiction = findings.some((f) => f.status === 'contradiction');
  const hasRecommendation = findings.some((f) => f.status === 'recommendation');
  const hasInsufficient = findings.some((f) => f.status === 'insufficient_data');

  if (hasContradiction) {
    verdict = 'contradictions';
  } else if (hasRecommendation && verdict === 'approved') {
    verdict = 'recommendations';
  } else if (hasInsufficient && verdict === 'approved') {
    verdict = 'insufficient_data';
  }

  let recommendedProposal: ExpertReviewProposal | null = null;
  if (obj.recommendedProposal && typeof obj.recommendedProposal === 'object') {
    const prop = obj.recommendedProposal as Record<string, unknown>;
    const fieldKey = asNonEmptyString(prop.fieldKey);
    const value = asNonEmptyString(prop.value);
    const allowedField = spec.allowedProposalFields.find((f) => f.fieldKey === fieldKey);
    if (allowedField && value.length > 0) {
      recommendedProposal = {
        label: asNonEmptyString(prop.label, allowedField.label),
        fieldKey,
        value,
      };
    }
  }

  return {
    target,
    expertMode: spec.expertMode,
    sourceHash,
    verdict,
    summary: asNonEmptyString(obj.summary, findings[0].comment),
    findings,
    recommendedProposal,
    teacherDecision: 'pending',
    reviewedAt: new Date().toISOString(),
  };
}
