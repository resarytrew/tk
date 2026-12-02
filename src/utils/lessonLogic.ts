import type {
  AssessmentCriterion,
  ExpertReview,
  ExpertReviewTarget,
  FgosLevel,
  LessonDraft,
  LessonMethod,
  LessonStage,
  StepId,
  StepValidationResult,
} from '../types/lesson';
import {
  createEmptyDraft,
  PEDAGOGICAL_TECHNOLOGIES,
  type SubjectItem,
} from '../data/catalogs';
import { migrateLessonDraft } from '../domain/lessonMigration';

export function normalizeLessonDraft(raw: Partial<LessonDraft> | null | undefined): LessonDraft {
  return migrateLessonDraft(raw).draft;
}

export function inferFgosLevelFromGrade(gradeRaw: string): FgosLevel {
  const match = (gradeRaw ?? '').match(/\d+/);
  if (!match) return 'ООО (5-9)';
  const num = parseInt(match[0], 10);
  if (num >= 1 && num <= 4) return 'НОО (1-4)';
  if (num >= 10 && num <= 11) return 'СОО (10-11)';
  return 'ООО (5-9)';
}

export function filterSubjects(query: string, subjects: SubjectItem[]): SubjectItem[] {
  const normalized = (query ?? '').trim().toLowerCase();
  if (!normalized) return subjects;
  return subjects.filter(
    (s) =>
      s.name.toLowerCase().includes(normalized) ||
      s.category.toLowerCase().includes(normalized)
  );
}

export function findInvalidStageDurations(stages: LessonStage[]): LessonStage[] {
  if (!Array.isArray(stages)) return [];
  return stages.filter((s) => {
    const val = Number(s?.durationMinutes);
    return !Number.isFinite(val) || val <= 0 || val > 180;
  });
}

export function validateStep(step: StepId, draft: LessonDraft): StepValidationResult {
  const errors: string[] = [];
  const safe = draft ?? createEmptyDraft();
  const technologies = Array.isArray(safe.technologies) ? safe.technologies : [];
  const hasPrimaryTech =
    typeof safe.primaryTechnologyId === 'string' && safe.primaryTechnologyId.trim().length > 0;
  const params = safe.parameters;
  const goals = safe.goals;
  const stages = Array.isArray(safe.stages) ? safe.stages : [];
  const materials = safe.materials;

  if (step === 1) {
    if (!(safe.subject ?? '').trim()) {
      errors.push('Выберите учебный предмет.');
    }
    if (!hasPrimaryTech && technologies.length === 0) {
      errors.push('Выберите ведущую или дополнительную педагогическую технологию.');
    }
  }

  if (step === 2) {
    if (!(params?.grade ?? '').trim()) {
      errors.push('Укажите класс (например, 7 или 10).');
    }
    if (!(params?.topic ?? '').trim()) {
      errors.push('Введите тему урока.');
    }
    const duration = Number(params?.durationMinutes);
    if (!Number.isFinite(duration) || duration < 15 || duration > 180) {
      errors.push('Длительность урока должна быть от 15 до 180 минут.');
    }
  }

  if (step === 3) {
    if (!(goals?.mainGoal ?? '').trim()) {
      errors.push('Сформулируйте или сгенерируйте главную цель урока.');
    }
    if ((goals?.subjectResults ?? []).length === 0) {
      errors.push('Добавьте хотя бы один предметный результат.');
    }
  }

  if (step === 4) {
    if (stages.length === 0) {
      errors.push('Сформируйте план урока (минимум 1 этап).');
    } else {
      const invalidStages = findInvalidStageDurations(stages);
      if (invalidStages.length > 0) {
        errors.push(
          'Длительность каждого этапа должна быть положительным числом (от 1 до 180 минут).'
        );
      }
    }
  }

  if (step === 5) {
    const tasksCount = (materials?.worksheetTasks ?? []).length;
    const criteriaCount = (materials?.criteria ?? []).length;
    if (tasksCount === 0 && criteriaCount === 0) {
      errors.push('Добавьте дидактические задания или критерии оценивания.');
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

export function calculateTotalDuration(stages: LessonStage[]): number {
  if (!Array.isArray(stages)) return 0;
  return stages.reduce((sum, stage) => sum + (Number(stage.durationMinutes) || 0), 0);
}

export interface DurationStatus {
  total: number;
  target: number;
  diff: number;
  status: 'exact' | 'under' | 'over' | 'invalid';
  hasInvalidDuration: boolean;
  label: string;
}

export function getDurationStatus(stages: LessonStage[], targetMinutes: number): DurationStatus {
  const total = calculateTotalDuration(stages);
  const diff = total - targetMinutes;
  const invalidStages = findInvalidStageDurations(stages);

  if (invalidStages.length > 0) {
    return {
      total,
      target: targetMinutes,
      diff,
      status: 'invalid',
      hasInvalidDuration: true,
      label: `Ошибка хронометража: найдено ${invalidStages.length} этап(ов) с некорректной длительностью (≤ 0 мин)`,
    };
  }

  if (diff === 0) {
    return {
      total,
      target: targetMinutes,
      diff: 0,
      status: 'exact',
      hasInvalidDuration: false,
      label: `${total} / ${targetMinutes} мин — хронометраж точный`,
    };
  }
  if (diff < 0) {
    return {
      total,
      target: targetMinutes,
      diff,
      status: 'under',
      hasInvalidDuration: false,
      label: `${total} / ${targetMinutes} мин — свободно ${Math.abs(diff)} мин`,
    };
  }
  return {
    total,
    target: targetMinutes,
    diff,
    status: 'over',
    hasInvalidDuration: false,
    label: `${total} / ${targetMinutes} мин — превышение на ${diff} мин`,
  };
}

export function buildDefaultMethodsForTechnologies(technologyIds: string[]): LessonMethod[] {
  const methods: LessonMethod[] = [];
  for (const techId of technologyIds ?? []) {
    const tech = PEDAGOGICAL_TECHNOLOGIES.find((t) => t.id === techId);
    if (!tech) continue;
    tech.defaultMethods.forEach((m, index) => {
      methods.push({
        id: `${tech.id}-m-${index + 1}`,
        name: m.name,
        technologyId: tech.id,
        technologyName: tech.name,
        stageHint: m.stageHint,
        description: m.description,
        selected: true,
      });
    });
  }
  return methods;
}

/**
 * Merges teacher methods with AI-generated methods so teacher selections AND explicit
 * rejections (selected: false) are NEVER silently overwritten or re-enabled on regeneration.
 */
export function mergeTeacherAndAiMethods(
  existing: LessonMethod[],
  incoming: LessonMethod[]
): LessonMethod[] {
  const safeExisting = Array.isArray(existing) ? existing : [];
  const safeIncoming = Array.isArray(incoming) ? incoming : [];

  const seenNames = new Set<string>();
  const result: LessonMethod[] = [];

  for (const item of safeExisting) {
    const key = (item.name ?? '').trim().toLowerCase();
    if (!key || seenNames.has(key)) continue;
    seenNames.add(key);
    result.push({ ...item });
  }

  for (const item of safeIncoming) {
    const key = (item.name ?? '').trim().toLowerCase();
    if (!key || seenNames.has(key)) continue;
    seenNames.add(key);
    result.push({
      ...item,
      selected: item.selected ?? true,
    });
  }
  return result;
}

export function calculateMaxRubricPoints(criteria: AssessmentCriterion[]): number {
  if (!Array.isArray(criteria)) return 0;
  return criteria.reduce((sum, item) => sum + (Number(item.maxPoints) || 0), 0);
}

export interface GradeScaleBand {
  grade: '5 (Отлично)' | '4 (Хорошо)' | '3 (Удовлетворительно)' | '2 (Требуется доработка)';
  minPoints: number;
  maxPoints: number;
}

/**
 * Strictly non-overlapping, valid descending partition of [0..maxPoints] for every integer >= 1.
 */
export function calculateGradeScale(maxPoints: number): GradeScaleBand[] {
  const max = Math.floor(Number(maxPoints) || 0);
  if (max <= 0) return [];

  if (max === 1) {
    return [
      { grade: '5 (Отлично)', minPoints: 1, maxPoints: 1 },
      { grade: '2 (Требуется доработка)', minPoints: 0, maxPoints: 0 },
    ];
  }
  if (max === 2) {
    return [
      { grade: '5 (Отлично)', minPoints: 2, maxPoints: 2 },
      { grade: '4 (Хорошо)', minPoints: 1, maxPoints: 1 },
      { grade: '2 (Требуется доработка)', minPoints: 0, maxPoints: 0 },
    ];
  }
  if (max === 3) {
    return [
      { grade: '5 (Отлично)', minPoints: 3, maxPoints: 3 },
      { grade: '4 (Хорошо)', minPoints: 2, maxPoints: 2 },
      { grade: '3 (Удовлетворительно)', minPoints: 1, maxPoints: 1 },
      { grade: '2 (Требуется доработка)', minPoints: 0, maxPoints: 0 },
    ];
  }

  const g5 = Math.min(max, Math.max(3, Math.ceil(max * 0.85)));
  const g4 = Math.min(g5 - 1, Math.max(2, Math.ceil(max * 0.65)));
  const g3 = Math.min(g4 - 1, Math.max(1, Math.ceil(max * 0.45)));

  return [
    { grade: '5 (Отлично)', minPoints: g5, maxPoints: max },
    { grade: '4 (Хорошо)', minPoints: g4, maxPoints: g5 - 1 },
    { grade: '3 (Удовлетворительно)', minPoints: g3, maxPoints: g4 - 1 },
    { grade: '2 (Требуется доработка)', minPoints: 0, maxPoints: g3 - 1 },
  ];
}

export function sanitizeFilename(subject: string, grade: string, topic: string): string {
  const raw = `Техкарта_${subject || 'Урок'}_${grade ? grade + 'кл_' : ''}${topic || 'ФГОС'}`;
  return (
    raw
      .replace(/[\\/:*?"<>|]+/g, '')
      .replace(/\s+/g, '_')
      .slice(0, 72) + '.docx'
  );
}

export function getCompletionPercentage(draft: LessonDraft): number {
  if (!draft) return 0;
  let score = 0;
  if (draft.subject) score += 15;
  if (draft.primaryTechnologyId || (draft.technologies ?? []).length > 0) score += 10;
  if (draft.parameters?.grade && draft.parameters?.topic) score += 15;
  if (draft.goals?.mainGoal && (draft.goals?.subjectResults ?? []).length > 0) score += 20;
  if ((draft.stages ?? []).length > 0 && findInvalidStageDurations(draft.stages).length === 0) {
    score += 20;
  }
  if (
    (draft.materials?.worksheetTasks ?? []).length > 0 ||
    (draft.materials?.criteria ?? []).length > 0
  ) {
    score += 20;
  }
  return Math.min(100, score);
}

/**
 * Lightweight deterministic FNV-1a string hash for tracking dependent artifact staleness.
 */
function fnv1aHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export function computeGoalsHash(draft: LessonDraft): string {
  return fnv1aHash(
    JSON.stringify({
      subject: draft.subject,
      primaryTech: draft.primaryTechnologyId,
      technologies: draft.technologies ?? [],
      parameters: draft.parameters,
      concept: draft.concept,
      goals: draft.goals,
      learningOutcomes: draft.learningOutcomes ?? [],
      entryDiagnostic: draft.entryDiagnostic ?? null,
      learningEvidences: draft.learningEvidences ?? [],
      formativeCheckpoints: draft.formativeCheckpoints ?? [],
    })
  );
}

/**
 * Full upstream dependency hash for lesson stages (P0 fix: includes subjectContent,
 * contentScope, UbD criteria, and classOrganization so editing any of them marks stages stale).
 */
export function computeStageDependenciesHash(draft: LessonDraft): string {
  return fnv1aHash(
    JSON.stringify({
      goalsHash: computeGoalsHash(draft),
      subjectContent: draft.subjectContent,
      criteria: draft.materials?.criteria ?? [],
      classOrganization: draft.classOrganization ?? null,
    })
  );
}

export function computeStagesHash(draft: LessonDraft): string {
  return fnv1aHash(
    JSON.stringify({
      stageDepsHash: computeStageDependenciesHash(draft),
      methods: (draft.methods ?? []).map((m) => ({
        id: m.id,
        name: m.name,
        selected: m.selected,
      })),
      selectedFindingIds: draft.selectedFindingIds ?? [],
      stages: (draft.stages ?? []).map((s) => ({
        id: s.id,
        title: s.title,
        stageGoal: s.stageGoal,
        duration: s.durationMinutes,
        method: s.methodUsed,
        workForm: s.workForm,
        teacher: s.teacherActivity,
        student: s.studentActivity,
        uud: s.uudFormed,
        outcome: s.expectedOutcome,
        linkedOutcomeIds: s.linkedOutcomeIds ?? [],
      })),
      learningActivities: draft.learningActivities ?? [],
      adaptiveBranches: draft.adaptiveBranches ?? [],
      sources: draft.sources ?? [],
    })
  );
}

export function computeLessonAuditHash(draft: LessonDraft): string {
  return fnv1aHash(
    JSON.stringify({
      stagesHash: computeStagesHash(draft),
      materials: draft.materials,
      fgosExtras: draft.fgosExtras,
    })
  );
}

/**
 * Granular hash for stage-by-stage ExpertReview targets so editing any field inside
 * a block (or its direct upstream inputs) immediately marks that block's review stale.
 */
export function computeTargetHash(draft: LessonDraft, target: ExpertReviewTarget): string {
  switch (target) {
    case 'parameters':
      return fnv1aHash(
        JSON.stringify({
          subject: draft.subject,
          primaryTech: draft.primaryTechnologyId,
          parameters: draft.parameters,
        })
      );
    case 'goals':
      return computeGoalsHash(draft);
    case 'subjectContent':
      return fnv1aHash(
        JSON.stringify({
          subject: draft.subject,
          topic: draft.parameters?.topic,
          grade: draft.parameters?.grade,
          paragraph: draft.parameters?.textbookParagraph,
          frp: draft.parameters?.workProgramRequirements,
          subjectResults: draft.goals?.subjectResults,
          subjectContent: draft.subjectContent,
        })
      );
    case 'technologies':
      return fnv1aHash(
        JSON.stringify({
          subject: draft.subject,
          duration: draft.parameters?.durationMinutes,
          primaryTech: draft.primaryTechnologyId,
          technologies: draft.technologies ?? [],
          methods: (draft.methods ?? []).map((m) => ({
            name: m.name,
            selected: m.selected,
          })),
          selectedFindingIds: draft.selectedFindingIds ?? [],
        })
      );
    case 'lessonPlan':
      return computeStagesHash(draft);
    case 'materials':
      return fnv1aHash(
        JSON.stringify({
          stagesHash: computeStagesHash(draft),
          worksheetTasks: draft.materials?.worksheetTasks ?? [],
          groupActivityTitle: draft.materials?.groupActivityTitle,
          groupActivityDescription: draft.materials?.groupActivityDescription,
          glossary: draft.materials?.glossary ?? [],
          miniQuiz: draft.materials?.miniQuiz ?? [],
          homeworkBasic: draft.materials?.homeworkBasic,
          homeworkCreative: draft.materials?.homeworkCreative,
          advancedMaterials: draft.materials?.advancedMaterials ?? [],
        })
      );
    case 'assessment':
      return fnv1aHash(
        JSON.stringify({
          goalsHash: computeGoalsHash(draft),
          criteria: draft.materials?.criteria ?? [],
          reflection: draft.materials?.reflection,
        })
      );
  }
}

export function isExpertReviewStale(draft: LessonDraft, target: ExpertReviewTarget): boolean {
  const review = draft.expertReviews?.[target];
  if (!review || !review.sourceHash) return false;
  return review.sourceHash !== computeTargetHash(draft, target);
}

export interface StaleMaterialFlags {
  stagesStale: boolean;
  materialsStale: boolean;
  presentationStale: boolean;
  aiAuditStale: boolean;
  staleLabels: string[];
}

export function getStaleMaterialFlags(draft: LessonDraft): StaleMaterialFlags {
  const sync = draft.syncMeta ?? {};
  const stageDepsHash = computeStageDependenciesHash(draft);
  const stagesHash = computeStagesHash(draft);
  const auditHash = computeLessonAuditHash(draft);

  const stagesStale =
    Boolean(sync.stagesSourceHash) &&
    (draft.stages?.length ?? 0) > 0 &&
    sync.stagesSourceHash !== stageDepsHash &&
    sync.stagesSourceHash !== computeGoalsHash(draft);

  const materialsStale =
    Boolean(sync.materialsSourceHash) &&
    ((draft.materials?.worksheetTasks?.length ?? 0) > 0 ||
      (draft.materials?.criteria?.length ?? 0) > 0) &&
    sync.materialsSourceHash !== stagesHash;

  const presentationStale =
    Boolean(sync.presentationSourceHash) &&
    (draft.presentation?.slides?.length ?? 0) > 0 &&
    sync.presentationSourceHash !== stagesHash;

  const aiAuditStale =
    Boolean(draft.aiAudit?.sourceHash) && draft.aiAudit?.sourceHash !== auditHash;

  const staleLabels: string[] = [];
  if (stagesStale) staleLabels.push('План урока');
  if (materialsStale) staleLabels.push('Дидактические материалы');
  if (presentationStale) staleLabels.push('Презентация');
  if (aiAuditStale) staleLabels.push('Экспертиза Ауры');

  return {
    stagesStale,
    materialsStale,
    presentationStale,
    aiAuditStale,
    staleLabels,
  };
}
