import type {
  AdaptiveBranch,
  AdvancedMaterialItem,
  AdvancedMaterialType,
  AiMethodologicalAudit,
  AiUsageRecord,
  AssessmentCriterion,
  AuraExpertModeId,
  ChatMessage,
  ClassroomProfile,
  CoDesignAlternative,
  CoDesignPhase,
  ContentScope,
  DidacticMaterials,
  EntryDiagnostic,
  EvidenceRecord,
  ExpertReview,
  ExpertReviewTarget,
  FgosCardExtras,
  FormativeCheckpoint,
  LearningActivity,
  LearningEvidence,
  LessonConcept,
  LessonDraft,
  LessonGoals,
  LessonMethod,
  LessonPatchProposal,
  LessonPresentation,
  LessonRehearsalResult,
  LessonStage,
  NormativeAlignment,
  PedagogicalFinding,
  StepId,
  SubjectContent,
  TeacherProfile,
  TechnologyRecommendation,
} from '../types/lesson';
import { getExpertReviewTargetSpec } from '../data/auraExpertModes';
import { PEDAGOGICAL_TECHNOLOGIES } from '../data/catalogs';
import {
  ADVANCED_MATERIAL_CATALOG,
  getPrimaryTechnologyById,
} from '../data/pedagogicalModels';
import { buildStepAwareAuraContext } from '../utils/auraContext';
import { isExpertReviewStale } from '../utils/lessonLogic';
import { validateSubjectContentResponse } from '../utils/aiValidation';
import { sanitizePayloadForAi } from '../domain/privacyFilter';

type UsageListener = (record: AiUsageRecord) => void;
const usageListeners = new Set<UsageListener>();

type PiiRedactionListener = (event: { totalRedactions: number; categories: string[] }) => void;
const piiListeners = new Set<PiiRedactionListener>();

export function subscribeAiUsage(listener: UsageListener): () => void {
  usageListeners.add(listener);
  return () => {
    usageListeners.delete(listener);
  };
}

export function subscribePiiRedaction(listener: PiiRedactionListener): () => void {
  piiListeners.add(listener);
  return () => {
    piiListeners.delete(listener);
  };
}

function notifyUsage(record: unknown) {
  if (record && typeof record === 'object' && 'totalTokens' in record) {
    const usage = record as AiUsageRecord;
    usageListeners.forEach((fn) => fn(usage));
  }
}

function notifyPiiRedaction(totalRedactions: number, categories: string[]) {
  if (totalRedactions > 0) {
    piiListeners.forEach((fn) => fn({ totalRedactions, categories }));
  }
}

// Ephemeral session token held STRICTLY in JS module memory (NEVER in localStorage/sessionStorage)
let inMemorySessionToken: string | null = null;
let inMemorySessionExpiresAt = 0;

async function ensureSessionToken(forceRefresh = false): Promise<string> {
  const now = Date.now();
  if (!forceRefresh && inMemorySessionToken && now < inMemorySessionExpiresAt - 60_000) {
    return inMemorySessionToken;
  }
  const resp = await fetch('/api/session', { method: 'GET' });
  if (!resp.ok) {
    throw new Error('Не удалось инициализировать защищённую сессию ИИ. Обновите страницу.');
  }
  const payload = (await resp.json()) as { token?: string; expiresAt?: string };
  if (!payload.token) {
    throw new Error('Сервер не выдал токен сессии ИИ.');
  }
  inMemorySessionToken = payload.token;
  const expTs = payload.expiresAt ? Date.parse(payload.expiresAt) : NaN;
  inMemorySessionExpiresAt = Number.isFinite(expTs) ? expTs : now + 10 * 60 * 60 * 1000;
  return inMemorySessionToken;
}

async function postJson<T>(url: string, body: unknown, retryOnAuth = true): Promise<T> {
  // Client-side PII masking before leaving browser
  const { sanitized, report } = sanitizePayloadForAi(body);
  if (report.redactionCount > 0) {
    notifyPiiRedaction(report.redactionCount, report.redactedCategories);
  }

  const token = await ensureSessionToken(false);
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Session-Token': token,
    },
    body: JSON.stringify(sanitized),
  });

  if (response.status === 401 && retryOnAuth) {
    await ensureSessionToken(true);
    return postJson<T>(url, body, false);
  }

  const rawText = await response.text();
  let data: unknown = null;
  if (rawText.trim().length > 0) {
    try {
      data = JSON.parse(rawText);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const errMsg =
      data &&
      typeof data === 'object' &&
      'error' in data &&
      typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Ошибка сервера (${response.status}). Повторите попытку.`;
    throw new Error(errMsg);
  }

  if (!data || typeof data !== 'object') {
    throw new Error('Сервер вернул пустой или некорректный ответ. Повторите попытку.');
  }

  if ('_usage' in data) {
    notifyUsage((data as { _usage?: unknown })._usage);
    const cleaned = { ...(data as Record<string, unknown>) };
    delete cleaned._usage;
    return cleaned as T;
  }
  return data as T;
}

function getTechNames(techIds: string[]): string[] {
  return (techIds ?? []).map(
    (id) => PEDAGOGICAL_TECHNOLOGIES.find((t) => t.id === id)?.name ?? id
  );
}

/**
 * P0 Fix: Excludes stale ExpertReviews so outdated decisions never pollute fresh AI generations.
 */
function formatApprovedStageDecisions(draft: LessonDraft): string {
  const entries = Object.values(draft.expertReviews ?? {}).filter(
    (r): r is ExpertReview =>
      Boolean(r && r.teacherDecision !== 'pending' && !isExpertReviewStale(draft, r.target))
  );
  if (entries.length === 0) return '';
  return entries
    .map((r) => {
      const decision =
        r.teacherDecision === 'accepted'
          ? 'принята рекомендация Ауры'
          : 'сохранена авторская формулировка педагога';
      return `- [${r.target}] (${decision}): ${r.summary}`;
    })
    .join('\n');
}

export async function checkNormativeAlignment(
  draft: LessonDraft,
  options?: { forceWebSearch?: boolean }
): Promise<NormativeAlignment> {
  const res = await postJson<{ normativeAlignment: NormativeAlignment }>(
    '/api/ai/normative-check',
    {
      subject: draft.subject,
      parameters: draft.parameters,
      forceWebSearch: Boolean(options?.forceWebSearch),
    }
  );
  return res.normativeAlignment;
}

export async function generateContentScope(draft: LessonDraft): Promise<ContentScope> {
  const primaryTech = getPrimaryTechnologyById(draft.primaryTechnologyId);
  const res = await postJson<{ contentScope: ContentScope }>('/api/ai/content-scope', {
    subject: draft.subject,
    agent: draft.agent,
    primaryTechnologyId: primaryTech.id,
    primaryTechnologyName: primaryTech.name,
    technologies: getTechNames(draft.technologies),
    supportingTechnologyIds: draft.technologies,
    parameters: draft.parameters,
  });
  return res.contentScope;
}

export async function generateBackwardDesign(draft: LessonDraft): Promise<{
  entryDiagnostic: EntryDiagnostic;
  learningEvidences: LearningEvidence[];
  criteria: AssessmentCriterion[];
  formativeCheckpoints: FormativeCheckpoint[];
}> {
  const primaryTech = getPrimaryTechnologyById(draft.primaryTechnologyId);
  return postJson('/api/ai/backward-design', {
    subject: draft.subject,
    agent: draft.agent,
    primaryTechnologyId: primaryTech.id,
    primaryTechnologyName: primaryTech.name,
    technologies: getTechNames(draft.technologies),
    supportingTechnologyIds: draft.technologies,
    parameters: draft.parameters,
    concept: draft.concept,
    goals: draft.goals,
    contentScope: draft.parameters.contentScope,
    learningOutcomes: draft.learningOutcomes,
    approvedDecisions: formatApprovedStageDecisions(draft),
  });
}

export async function verifySubjectClaims(
  draft: LessonDraft,
  claims?: string[]
): Promise<EvidenceRecord[]> {
  const res = await postJson<{ evidenceRecords: EvidenceRecord[] }>('/api/ai/verify-claims', {
    subject: draft.subject,
    parameters: draft.parameters,
    subjectContent: draft.subjectContent,
    claims,
  });
  return res.evidenceRecords;
}

export async function recommendTechnologies(
  draft: LessonDraft
): Promise<TechnologyRecommendation> {
  const res = await postJson<{ recommendation: TechnologyRecommendation }>(
    '/api/ai/recommend-technologies',
    {
      subject: draft.subject,
      agent: draft.agent,
      parameters: draft.parameters,
    }
  );
  return res.recommendation;
}

export async function generateLessonRehearsal(
  draft: LessonDraft,
  classroomProfile?: ClassroomProfile | null
): Promise<LessonRehearsalResult> {
  const primaryTech = getPrimaryTechnologyById(draft.primaryTechnologyId);
  const res = await postJson<{ rehearsal: LessonRehearsalResult }>('/api/ai/rehearsal', {
    subject: draft.subject,
    agent: draft.agent,
    primaryTechnologyId: primaryTech.id,
    primaryTechnologyName: primaryTech.name,
    technologies: getTechNames(draft.technologies),
    supportingTechnologyIds: draft.technologies,
    parameters: draft.parameters,
    concept: draft.concept,
    goals: draft.goals,
    stages: draft.stages,
    learningActivities: draft.learningActivities,
    classroomProfile: classroomProfile ?? undefined,
  });
  return res.rehearsal;
}

export async function generateSuperObjective(draft: LessonDraft) {
  const primaryTech = getPrimaryTechnologyById(draft.primaryTechnologyId);
  return postJson<{ superObjective: string; rationale: string }>('/api/ai/super-objective', {
    subject: draft.subject,
    agent: draft.agent,
    primaryTechnologyId: primaryTech.id,
    primaryTechnologyName: primaryTech.name,
    technologies: getTechNames(draft.technologies),
    supportingTechnologyIds: draft.technologies,
    parameters: draft.parameters,
  });
}

export async function generateGoals(draft: LessonDraft) {
  const primaryTech = getPrimaryTechnologyById(draft.primaryTechnologyId);
  return postJson<{ concept: LessonConcept; goals: LessonGoals }>('/api/ai/goals', {
    subject: draft.subject,
    agent: draft.agent,
    primaryTechnologyId: primaryTech.id,
    primaryTechnologyName: primaryTech.name,
    technologies: getTechNames(draft.technologies),
    supportingTechnologyIds: draft.technologies,
    parameters: draft.parameters,
    contentScope: draft.parameters.contentScope,
    approvedDecisions: formatApprovedStageDecisions(draft),
  });
}

export async function generateSubjectContent(draft: LessonDraft): Promise<SubjectContent> {
  const primaryTech = getPrimaryTechnologyById(draft.primaryTechnologyId);
  const raw = await postJson<unknown>('/api/ai/subject-content', {
    subject: draft.subject,
    agent: draft.agent,
    primaryTechnologyId: primaryTech.id,
    primaryTechnologyName: primaryTech.name,
    technologies: getTechNames(draft.technologies),
    supportingTechnologyIds: draft.technologies,
    parameters: draft.parameters,
    concept: draft.concept,
    goals: draft.goals,
    contentScope: draft.parameters.contentScope,
    approvedDecisions: formatApprovedStageDecisions(draft),
  });
  return validateSubjectContentResponse(raw);
}

export async function generateContentAndPlan(
  draft: LessonDraft,
  activeFindings: PedagogicalFinding[] = []
) {
  const primaryTech = getPrimaryTechnologyById(draft.primaryTechnologyId);
  const selectedMethods = (draft.methods ?? []).filter(
    (m) => m.selected || m.technologyId === 'custom'
  );
  return postJson<{
    methods: LessonMethod[];
    stages: LessonStage[];
    learningActivities: LearningActivity[];
    adaptiveBranches: AdaptiveBranch[];
  }>('/api/ai/content', {
    subject: draft.subject,
    agent: draft.agent,
    primaryTechnology: {
      id: primaryTech.id,
      name: primaryTech.name,
      canonicalStages: primaryTech.canonicalStages,
    },
    technologies: draft.technologies,
    technologyNames: getTechNames(draft.technologies),
    parameters: draft.parameters,
    concept: draft.concept,
    goals: draft.goals,
    contentScope: draft.parameters.contentScope,
    backwardDesign: {
      entryDiagnostic: draft.entryDiagnostic ?? null,
      learningEvidences: draft.learningEvidences ?? [],
      formativeCheckpoints: draft.formativeCheckpoints ?? [],
      criteria: draft.materials.criteria ?? [],
    },
    learningOutcomes: draft.learningOutcomes,
    classOrganization: draft.classOrganization,
    subjectContent: draft.subjectContent,
    selectedMethods,
    activeFindings,
    approvedDecisions: formatApprovedStageDecisions(draft),
  });
}

export async function improveLessonStage(params: {
  draft: LessonDraft;
  stage: LessonStage;
  instruction: string;
}) {
  const primaryTech = getPrimaryTechnologyById(params.draft.primaryTechnologyId);
  return postJson<LessonStage>('/api/ai/improve-stage', {
    subject: params.draft.subject,
    agent: params.draft.agent,
    primaryTechnologyId: primaryTech.id,
    primaryTechnologyName: primaryTech.name,
    technologies: getTechNames(params.draft.technologies),
    supportingTechnologyIds: params.draft.technologies,
    parameters: params.draft.parameters,
    concept: params.draft.concept,
    goals: params.draft.goals,
    subjectContent: params.draft.subjectContent,
    stage: params.stage,
    instruction: params.instruction,
  });
}

export async function generateMaterialsAndAssessment(draft: LessonDraft) {
  const primaryTech = getPrimaryTechnologyById(draft.primaryTechnologyId);
  return postJson<Omit<DidacticMaterials, 'advancedMaterials'>>('/api/ai/materials', {
    subject: draft.subject,
    agent: draft.agent,
    primaryTechnologyId: primaryTech.id,
    primaryTechnologyName: primaryTech.name,
    technologyNames: getTechNames(draft.technologies),
    supportingTechnologyIds: draft.technologies,
    parameters: draft.parameters,
    concept: draft.concept,
    goals: draft.goals,
    contentScope: draft.parameters.contentScope,
    backwardDesign: {
      entryDiagnostic: draft.entryDiagnostic ?? null,
      learningEvidences: draft.learningEvidences ?? [],
      formativeCheckpoints: draft.formativeCheckpoints ?? [],
      criteria: draft.materials.criteria ?? [],
    },
    learningOutcomes: draft.learningOutcomes,
    learningActivities: draft.learningActivities,
    subjectContent: draft.subjectContent,
    stages: draft.stages,
    approvedDecisions: formatApprovedStageDecisions(draft),
  });
}

export async function generateAdvancedMaterial(
  draft: LessonDraft,
  materialType: AdvancedMaterialType
) {
  const primaryTech = getPrimaryTechnologyById(draft.primaryTechnologyId);
  const meta = ADVANCED_MATERIAL_CATALOG.find((m) => m.type === materialType);
  return postJson<AdvancedMaterialItem>('/api/ai/advanced-material', {
    subject: draft.subject,
    agent: draft.agent,
    primaryTechnologyId: primaryTech.id,
    primaryTechnologyName: primaryTech.name,
    technologies: getTechNames(draft.technologies),
    supportingTechnologyIds: draft.technologies,
    parameters: draft.parameters,
    concept: draft.concept,
    goals: draft.goals,
    subjectContent: draft.subjectContent,
    stages: draft.stages,
    materialType,
    materialLabel: meta?.label ?? materialType,
    approvedDecisions: formatApprovedStageDecisions(draft),
  });
}

export async function generatePresentation(draft: LessonDraft) {
  return postJson<LessonPresentation>('/api/ai/presentation', {
    subject: draft.subject,
    agent: draft.agent,
    technologyNames: getTechNames(draft.technologies),
    parameters: draft.parameters,
    goals: draft.goals,
    stages: draft.stages,
    materials: draft.materials,
    theme: draft.presentation?.theme ?? 'academic_amber',
  });
}

export async function refineSlideBlock(params: {
  draft: LessonDraft;
  slideTitle: string;
  blockLabel: string;
  currentText: string;
  mode: 'shorter' | 'clearer' | 'vivid';
}) {
  return postJson<{ text: string }>('/api/ai/refine-slide-block', {
    subject: params.draft.subject,
    agent: params.draft.agent,
    parameters: params.draft.parameters,
    slideTitle: params.slideTitle,
    blockLabel: params.blockLabel,
    currentText: params.currentText,
    mode: params.mode,
  });
}

export async function generateFgosSummary(draft: LessonDraft) {
  const primaryTech = getPrimaryTechnologyById(draft.primaryTechnologyId);
  return postJson<FgosCardExtras>('/api/ai/fgos-summary', {
    subject: draft.subject,
    agent: draft.agent,
    primaryTechnologyId: primaryTech.id,
    primaryTechnologyName: primaryTech.name,
    technologyNames: getTechNames(draft.technologies),
    supportingTechnologyIds: draft.technologies,
    parameters: draft.parameters,
    goals: draft.goals,
    stages: draft.stages,
  });
}

export async function runAiMethodologicalAudit(
  draft: LessonDraft,
  sourceHash: string,
  activeFindings: PedagogicalFinding[] = [],
  extras?: { teacherProfile?: TeacherProfile | null; classroomProfile?: ClassroomProfile | null }
): Promise<AiMethodologicalAudit> {
  const context = buildStepAwareAuraContext(draft, 6, activeFindings, undefined, extras);
  const res = await postJson<{ audit: AiMethodologicalAudit }>('/api/ai/audit', {
    context,
    sourceHash,
  });
  return res.audit;
}

export async function runStageExpertReview(
  draft: LessonDraft,
  target: ExpertReviewTarget,
  sourceHash: string,
  activeFindings: PedagogicalFinding[] = [],
  extras?: { teacherProfile?: TeacherProfile | null; classroomProfile?: ClassroomProfile | null }
): Promise<ExpertReview> {
  const spec = getExpertReviewTargetSpec(target);
  const context = buildStepAwareAuraContext(draft, spec.step, activeFindings, spec.expertMode, extras);
  const res = await postJson<{ review: ExpertReview }>('/api/ai/stage-review', {
    target,
    context,
    sourceHash,
  });
  return res.review;
}

export async function sendAuraChatMessage(
  message: string,
  history: ChatMessage[],
  draft: LessonDraft,
  currentStep: StepId,
  activeFindings: PedagogicalFinding[] = [],
  expertMode?: AuraExpertModeId,
  options?: {
    coDesignPhase?: CoDesignPhase;
    teacherProfile?: TeacherProfile | null;
    classroomProfile?: ClassroomProfile | null;
  }
): Promise<{
  reply: string;
  nextPhase: CoDesignPhase;
  alternatives: CoDesignAlternative[];
  patchProposal: LessonPatchProposal | null;
}> {
  const context = buildStepAwareAuraContext(draft, currentStep, activeFindings, expertMode, {
    teacherProfile: options?.teacherProfile,
    classroomProfile: options?.classroomProfile,
  });
  return postJson('/api/ai/chat', {
    message,
    history,
    context,
    expertMode,
    coDesignPhase: options?.coDesignPhase ?? draft.coDesignSession?.currentPhase ?? 'diagnose',
    collaborationMode: draft.agent.collaborationMode ?? 'co_design',
    challengeLevel: draft.agent.challengeLevel ?? 'mentor',
    lockedFields: draft.lockedFields ?? [],
    lessonId: draft.id,
    revisionId: draft.revisionId ?? 1,
  });
}
