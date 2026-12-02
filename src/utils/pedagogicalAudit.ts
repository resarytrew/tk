import {
  getPrimaryTechnologyById,
  PRIMARY_TECHNOLOGY_MODELS,
} from '../data/pedagogicalModels';
import type {
  LessonDraft,
  LessonStage,
  PrimaryTechnologyId,
} from '../types/lesson';
import {
  calculateGradeScale,
  calculateMaxRubricPoints,
  calculateTotalDuration,
  findInvalidStageDurations,
  getStaleMaterialFlags,
} from './lessonLogic';

export type AuditCheckStatus = 'pass' | 'warn' | 'fail';

export interface TechnicalCheckItem {
  id: string;
  category:
    | 'structure'
    | 'timing'
    | 'completeness'
    | 'subject_sources'
    | 'assessment'
    | 'freshness';
  title: string;
  status: AuditCheckStatus;
  summary: string;
  recommendation: string;
  targetStep: 1 | 2 | 3 | 4 | 5;
}

export interface StructureComplianceResult {
  technologyName: string;
  expectedCount: number;
  actualCount: number;
  matchedCount: number;
  inOrder: boolean;
  orderViolations: number;
  compliancePercent: number;
  missingStageTitles: string[];
}

export interface TechnicalAuditReport {
  passedCount: number;
  warnCount: number;
  failCount: number;
  totalCount: number;
  status: 'ready' | 'needs_review' | 'has_errors';
  statusLabel: string;
  structureCompliance: StructureComplianceResult;
  checks: TechnicalCheckItem[];
}

const RUSSIAN_STOP_WORDS = new Set([
  'этап',
  'этапа',
  'урок',
  'урока',
  'уроке',
  'работа',
  'работы',
  'работу',
  'учащиеся',
  'ученики',
  'учеников',
  'учитель',
  'класс',
  'класса',
  'деятельность',
  'деятельности',
  'задание',
  'задания',
  'знание',
  'знаний',
  'знания',
  'новый',
  'новых',
  'нового',
  'учебный',
  'учебной',
  'учебных',
  'через',
  'после',
  'перед',
  'между',
  'также',
  'которые',
  'который',
  'своих',
  'своей',
  'тема',
  'темы',
  'теме',
]);

const PLACEHOLDER_TOKENS = new Set([
  'текст',
  'тест',
  'пример',
  'заглушка',
  'asdf',
  'qwerty',
  'todo',
  'lorem',
  'ipsum',
  '1234',
  '12345',
]);

/**
 * Technologies where dramatic UbD metaphor / main conflict is optional rather than mandatory
 * (skill-building, algorithm formation, modular/adaptive lessons).
 */
const UBD_METAPHOR_OPTIONAL_TECHNOLOGIES = new Set<PrimaryTechnologyId>([
  'practical_lesson',
  'galperin_method',
  'adaptive_lesson',
  'modular_lesson',
]);

function tokenizeRussian(text: string): string[] {
  return (text || '')
    .toLowerCase()
    .replace(/[^a-zа-яё0-9\s]+/gi, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !RUSSIAN_STOP_WORDS.has(w));
}

function stemMatch(a: string, b: string): boolean {
  const minLen = Math.min(a.length, b.length);
  if (minLen < 4) return a === b;
  const prefixLen = minLen >= 6 ? 5 : 4;
  return a.slice(0, prefixLen) === b.slice(0, prefixLen);
}

function isSubstantiveText(text: string | undefined, minLength = 12): boolean {
  const clean = (text ?? '').trim();
  if (clean.length < minLength) return false;
  const lower = clean.toLowerCase().replace(/[^a-zа-яё0-9\s]+/gi, ' ').trim();
  if (!lower) return false;
  const words = lower.split(/\s+/).filter(Boolean);
  if (words.length === 0) return false;
  const allPlaceholders = words.every(
    (w) => PLACEHOLDER_TOKENS.has(w) || w.length <= 2
  );
  return !allPlaceholders;
}

/**
 * Generates canonical timed lesson stages matching the selected primary technology
 * such that sum(durationMinutes) === targetDuration exactly.
 */
export function buildCanonicalStagesForTechnology(
  techId: PrimaryTechnologyId,
  targetDuration: number
): LessonStage[] {
  const model = getPrimaryTechnologyById(techId);
  const safeTarget = Math.max(15, Math.round(Number(targetDuration) || 45));
  const blueprints = model.canonicalStages;

  const rawDurations = blueprints.map((bp) =>
    Math.max(1, Math.round(safeTarget * bp.defaultRatio))
  );

  let currentSum = rawDurations.reduce((acc, n) => acc + n, 0);
  while (currentSum !== safeTarget) {
    if (currentSum < safeTarget) {
      let maxIdx = 0;
      for (let i = 1; i < blueprints.length; i++) {
        if (blueprints[i].defaultRatio > blueprints[maxIdx].defaultRatio) {
          maxIdx = i;
        }
      }
      rawDurations[maxIdx] += 1;
      currentSum += 1;
    } else {
      let largestIdx = -1;
      for (let i = 0; i < rawDurations.length; i++) {
        if (
          rawDurations[i] > 2 &&
          (largestIdx === -1 || rawDurations[i] > rawDurations[largestIdx])
        ) {
          largestIdx = i;
        }
      }
      if (largestIdx === -1) {
        largestIdx = rawDurations.findIndex((d) => d > 1);
      }
      if (largestIdx === -1) break;
      rawDurations[largestIdx] -= 1;
      currentSum -= 1;
    }
  }

  return blueprints.map((bp, idx) => ({
    id: `canon-${techId}-${idx + 1}`,
    title: bp.title,
    stageGoal: bp.purpose,
    durationMinutes: rawDurations[idx],
    methodUsed: model.shortName,
    workForm: bp.defaultWorkForm,
    teacherActivity: `Организует этап «${bp.title.replace(/^\d+\.\s*/, '')}»: ${bp.purpose}`,
    studentActivity: 'Выполняют учебные действия этапа, фиксируют результаты и аргументируют выводы.',
    uudFormed:
      idx === 0
        ? 'Регулятивные (самоорганизация), Личностные (мотивация)'
        : idx === blueprints.length - 1
        ? 'Регулятивные (рефлексия и самооценка), Личностные (смыслообразование)'
        : 'Познавательные (анализ и синтез), Коммуникативные (учебный диалог)',
    expectedOutcome: bp.purpose,
  }));
}

/**
 * Strictly checks lexical correspondence AND monotonic ordering against the canonical
 * stages of the selected primary technology. Never awards blind positional points.
 */
export function evaluateStructureCompliance(
  primaryTechnologyId: PrimaryTechnologyId,
  stages: LessonStage[]
): StructureComplianceResult {
  const model = getPrimaryTechnologyById(primaryTechnologyId);
  const safeStages = Array.isArray(stages) ? stages : [];
  const expected = model.canonicalStages;

  if (safeStages.length === 0) {
    return {
      technologyName: model.name,
      expectedCount: expected.length,
      actualCount: 0,
      matchedCount: 0,
      inOrder: true,
      orderViolations: 0,
      compliancePercent: 0,
      missingStageTitles: expected.map((s) => s.title),
    };
  }

  const stagePureTitleTokens = safeStages.map((s) => tokenizeRussian(s.title));
  const stageGoalTokens = safeStages.map((s) => tokenizeRussian(s.stageGoal ?? ''));
  const stageFullTokens = safeStages.map((s) =>
    tokenizeRussian(`${s.title} ${s.stageGoal ?? ''} ${s.methodUsed} ${s.expectedOutcome}`)
  );

  // Score all (bpIdx, stageIdx) pairs and assign strongest lexical matches first (max-weight greedy)
  const candidates: { bpIdx: number; stageIdx: number; score: number }[] = [];

  expected.forEach((bp, bpIdx) => {
    const bpTitleTokens = tokenizeRussian(bp.title);
    const bpFullTokens = tokenizeRussian(`${bp.title} ${bp.purpose}`);

    for (let sIdx = 0; sIdx < safeStages.length; sIdx++) {
      const sPureTitle = stagePureTitleTokens[sIdx];
      const sGoal = stageGoalTokens[sIdx];
      const sFull = stageFullTokens[sIdx];

      let pureTitleHits = 0;
      let goalHits = 0;
      for (const bt of bpTitleTokens) {
        if (sPureTitle.some((st) => stemMatch(bt, st))) {
          pureTitleHits += 1;
        } else if (sGoal.some((st) => stemMatch(bt, st))) {
          goalHits += 1;
        }
      }

      let fullHits = 0;
      for (const bt of bpFullTokens) {
        if (sFull.some((st) => stemMatch(bt, st))) {
          fullHits += 1;
        }
      }

      // Require either a direct title/goal stem match OR at least 2 distinct full-text stem hits
      const score =
        pureTitleHits >= 1
          ? pureTitleHits * 6 + goalHits * 2 + fullHits
          : goalHits >= 1
          ? goalHits * 2 + fullHits
          : fullHits >= 2
          ? fullHits
          : 0;

      if (score > 0) {
        candidates.push({ bpIdx, stageIdx: sIdx, score });
      }
    }
  });

  candidates.sort((a, b) => b.score - a.score || a.bpIdx - b.bpIdx || a.stageIdx - b.stageIdx);

  const usedBpIndices = new Set<number>();
  const usedStageIndices = new Set<number>();
  const matchedPairs: { bpIdx: number; stageIdx: number }[] = [];

  for (const cand of candidates) {
    if (usedBpIndices.has(cand.bpIdx) || usedStageIndices.has(cand.stageIdx)) continue;
    usedBpIndices.add(cand.bpIdx);
    usedStageIndices.add(cand.stageIdx);
    matchedPairs.push({ bpIdx: cand.bpIdx, stageIdx: cand.stageIdx });
  }

  matchedPairs.sort((a, b) => a.bpIdx - b.bpIdx);

  const missingStageTitles: string[] = expected
    .filter((_, bpIdx) => !usedBpIndices.has(bpIdx))
    .map((bp) => bp.title);

  // Check monotonic ordering of matched canonical stages (inversions)
  let orderViolations = 0;
  for (let i = 0; i < matchedPairs.length; i++) {
    for (let j = i + 1; j < matchedPairs.length; j++) {
      if (matchedPairs[i].stageIdx > matchedPairs[j].stageIdx) {
        orderViolations += 1;
      }
    }
  }

  const matchedCount = matchedPairs.length;
  const inOrder = orderViolations === 0;

  const baseCoverage = (matchedCount / Math.max(1, expected.length)) * 100;
  // Penalize inversions explicitly so reversed stages can NEVER score high
  const maxPossibleInversions = Math.max(1, (matchedCount * (matchedCount - 1)) / 2);
  const orderPenalty = inOrder
    ? 0
    : Math.min(60, Math.round((orderViolations / maxPossibleInversions) * 60) + 15);
  const countPenalty =
    Math.abs(safeStages.length - expected.length) >= 3 ? 15 : 0;

  const compliancePercent = Math.max(
    0,
    Math.min(100, Math.round(baseCoverage - orderPenalty - countPenalty))
  );

  return {
    technologyName: model.name,
    expectedCount: expected.length,
    actualCount: safeStages.length,
    matchedCount,
    inOrder,
    orderViolations,
    compliancePercent,
    missingStageTitles,
  };
}

/**
 * Honest Tier 1 Deterministic Technical Verification (free, instant).
 * Deliberately does NOT claim a "100/100 methodological readiness" score —
 * it checks only verifiable structural, timing, completeness, scale, and freshness invariants.
 * Genuine semantic/pedagogical quality is evaluated separately by Aura (Tier 2 AI Audit).
 */
export function runTechnicalAudit(draft: LessonDraft): TechnicalAuditReport {
  const checks: TechnicalCheckItem[] = [];

  // 1. Structure & Order compliance
  const structureCompliance = evaluateStructureCompliance(
    draft.primaryTechnologyId,
    draft.stages
  );
  const structureStatus: AuditCheckStatus =
    draft.stages.length === 0
      ? 'fail'
      : !structureCompliance.inOrder
      ? 'fail'
      : structureCompliance.compliancePercent >= 75
      ? 'pass'
      : structureCompliance.compliancePercent >= 45
      ? 'warn'
      : 'fail';

  const structureSummary =
    draft.stages.length === 0
      ? `Этапы урока ещё не созданы (ожидается ${structureCompliance.expectedCount} этапов по модели «${structureCompliance.technologyName}»).`
      : !structureCompliance.inOrder
      ? `Нарушен канонический порядок этапов (инверсий: ${structureCompliance.orderViolations}). Совпадений по содержанию: ${structureCompliance.matchedCount}/${structureCompliance.expectedCount} (${structureCompliance.compliancePercent}%).`
      : `Совпадение по этапам «${structureCompliance.technologyName}»: ${structureCompliance.matchedCount} из ${structureCompliance.expectedCount} (${structureCompliance.compliancePercent}%), порядок соблюдён.`;

  const structureRecommendation =
    !structureCompliance.inOrder
      ? 'Восстановите каноническую последовательность этапов на шаге 4 (можно нажать «Канон технологии» или переставить этапы).'
      : structureCompliance.missingStageTitles.length > 0
      ? `Уточните или добавьте недостающие этапы на шаге 4: ${structureCompliance.missingStageTitles.slice(0, 2).join(', ')}.`
      : 'Структура и последовательность этапов формально соответствуют выбранной технологии.';

  checks.push({
    id: 'structure',
    category: 'structure',
    title: 'Структура и порядок этапов технологии',
    status: structureStatus,
    summary: structureSummary,
    recommendation: structureRecommendation,
    targetStep: 4,
  });

  // 2. Timing & Positive Durations Check
  const targetMinutes = Number(draft.parameters?.durationMinutes) || 45;
  const invalidDurations = findInvalidStageDurations(draft.stages);
  const actualMinutes = calculateTotalDuration(draft.stages);
  const diff = Math.abs(actualMinutes - targetMinutes);

  let timingStatus: AuditCheckStatus = 'fail';
  let timingSummary = '';
  let timingRec = '';

  if (draft.stages.length === 0) {
    timingStatus = 'fail';
    timingSummary = `Время этапов не распределено (цель: ${targetMinutes} мин).`;
    timingRec = 'Сформируйте этапы урока на шаге 4.';
  } else if (invalidDurations.length > 0) {
    timingStatus = 'fail';
    timingSummary = `Обнаружены этапы с некорректной длительностью (≤ 0 или > 180 мин): ${invalidDurations.length} шт.`;
    timingRec = 'Укажите положительное число минут для каждого этапа на шаге 4.';
  } else if (diff === 0) {
    timingStatus = 'pass';
    timingSummary = `Все этапы имеют положительную длительность; сумма точно равна ${targetMinutes} мин.`;
    timingRec = 'Хронометраж сбалансирован по сумме минут.';
  } else if (diff <= 3) {
    timingStatus = 'warn';
    timingSummary = `Небольшое расхождение на ${diff} мин (${actualMinutes} мин вместо ${targetMinutes} мин).`;
    timingRec = 'Скорректируйте 1–2 этапа на шаге 4 для точного совпадения.';
  } else {
    timingStatus = 'fail';
    timingSummary = `Расхождение хронометража на ${diff} мин (${actualMinutes} мин вместо ${targetMinutes} мин).`;
    timingRec = 'Перераспределите минуты этапов на шаге 4.';
  }

  checks.push({
    id: 'timing',
    category: 'timing',
    title: 'Корректность хронометража',
    status: timingStatus,
    summary: timingSummary,
    recommendation: timingRec,
    targetStep: 4,
  });

  // 3. Field Substantiveness & Contextual UbD Completeness
  const ubdOptional = UBD_METAPHOR_OPTIONAL_TECHNOLOGIES.has(draft.primaryTechnologyId);
  const missingCoreFields: string[] = [];

  if (!isSubstantiveText(draft.goals?.mainGoal, 15)) {
    missingCoreFields.push('главная цель урока');
  }
  const substantiveResults = (draft.goals?.subjectResults ?? []).filter((r) =>
    isSubstantiveText(r, 10)
  );
  if (substantiveResults.length === 0) {
    missingCoreFields.push('предметные результаты');
  }

  const weakStages = draft.stages.filter(
    (s) =>
      !isSubstantiveText(s.title, 5) ||
      !isSubstantiveText(s.teacherActivity, 15) ||
      !isSubstantiveText(s.studentActivity, 15)
  );
  if (draft.stages.length > 0 && weakStages.length > 0) {
    missingCoreFields.push(`незаполненные/формальные этапы (${weakStages.length} шт.)`);
  }

  const missingConceptFields: string[] = [];
  if (!isSubstantiveText(draft.concept?.problemQuestion, 10)) {
    missingConceptFields.push('проблемный вопрос');
  }
  if (!isSubstantiveText(draft.concept?.bigIdea, 10)) {
    missingConceptFields.push('большая идея');
  }
  if (!ubdOptional) {
    if (!isSubstantiveText(draft.concept?.lessonMetaphor, 8)) {
      missingConceptFields.push('метафора урока');
    }
    if (!isSubstantiveText(draft.concept?.mainConflict, 10)) {
      missingConceptFields.push('противоречие');
    }
  }

  const completenessStatus: AuditCheckStatus =
    missingCoreFields.length > 0
      ? 'fail'
      : missingConceptFields.length > 0
      ? 'warn'
      : 'pass';

  checks.push({
    id: 'completeness',
    category: 'completeness',
    title: 'Полнота и содержательность ключевых полей',
    status: completenessStatus,
    summary:
      missingCoreFields.length > 0
        ? `Не заполнены или слишком короткие обязательные поля: ${missingCoreFields.join(', ')}.`
        : missingConceptFields.length > 0
        ? `Обязательные поля заполнены, но пусты смысловые опоры концепции: ${missingConceptFields.join(', ')}.`
        : ubdOptional
        ? 'Цели, этапы и ключевые опоры заполнены содержательно (художественная метафора необязательна для выбранной технологии).'
        : 'Цели, результаты, концепция урока и описания всех этапов заполнены содержательно.',
    recommendation:
      missingCoreFields.length > 0
        ? 'Заполните цели на шаге 3 и подробные действия учителя/учеников на шаге 4 (избегайте коротких заглушек).'
        : missingConceptFields.length > 0
        ? 'При желании дополните концепцию урока на шаге 3 для усиления драматургии.'
        : 'Формальные требования к заполненности карты выполнены.',
    targetStep: missingCoreFields.some((f) => f.includes('этап')) ? 4 : 3,
  });

  // 4. Subject Content Core & Normative/Subject Sources (P0 fix: valueOrientations alone NEVER passes as a subject source)
  const sc = draft.subjectContent;
  const substantiveConcepts = (sc?.keyConcepts ?? []).filter((c) => isSubstantiveText(c, 4));
  const substantiveOutline = (sc?.lessonPlanOutline ?? []).filter((p) => isSubstantiveText(p, 8));
  const hasSources =
    isSubstantiveText(draft.parameters?.textbookParagraph, 15) ||
    isSubstantiveText(draft.parameters?.workProgramRequirements, 15) ||
    (sc?.groundingCitations?.length ?? 0) > 0 ||
    (sc?.evidenceRecords?.some((e) => e.matchedFragmentVerified) ?? false);

  let sourcesStatus: AuditCheckStatus = 'pass';
  if (substantiveConcepts.length === 0 || substantiveOutline.length === 0) {
    sourcesStatus = 'fail';
  } else if (!hasSources) {
    sourcesStatus = 'warn';
  }

  checks.push({
    id: 'subject_sources',
    category: 'subject_sources',
    title: 'Предметное ядро и опора на источники (учебник / ФРП)',
    status: sourcesStatus,
    summary:
      substantiveConcepts.length === 0 || substantiveOutline.length === 0
        ? `Предметное ядро неполное (содержательных понятий: ${substantiveConcepts.length}, пунктов плана: ${substantiveOutline.length}).`
        : hasSources
        ? `Предметное ядро задано (${substantiveConcepts.length} понятий, ${substantiveOutline.length} пунктов), указаны предметные/нормативные источники.`
        : `Предметное ядро заполнено (${substantiveConcepts.length} понятий), но не указаны параграф учебника, требования ФРП или подтверждённые предметные источники.`,
    recommendation:
      sourcesStatus === 'fail'
        ? 'Сгенерируйте или заполните «Предметное ядро» на шаге 2/4 (ключевые понятия и план содержания).'
        : sourcesStatus === 'warn'
        ? 'Добавьте выдержку из параграфа, требования ФРП или выполните нормативную/фактологическую верификацию на шаге 2/4.'
        : 'Урок опирается и на предметное ядро, и на нормативно-содержательные источники.',
    targetStep: sourcesStatus === 'warn' ? 2 : 4,
  });

  // 5. Assessment, Tasks, Reflection & Grade Scale Integrity
  const tasksCount = (draft.materials?.worksheetTasks ?? []).filter(
    (t) => isSubstantiveText(t.title, 4) && isSubstantiveText(t.instruction, 10)
  ).length;
  const criteriaList = draft.materials?.criteria ?? [];
  const maxPoints = calculateMaxRubricPoints(criteriaList);
  const gradeScale = calculateGradeScale(maxPoints);
  let hasScaleOverlap = false;
  for (let i = 0; i < gradeScale.length; i++) {
    if (gradeScale[i].minPoints > gradeScale[i].maxPoints) hasScaleOverlap = true;
    if (i > 0 && gradeScale[i].maxPoints >= gradeScale[i - 1].minPoints) {
      hasScaleOverlap = true;
    }
  }
  const hasReflection = isSubstantiveText(draft.materials?.reflection?.techniqueName, 3);

  let assessmentStatus: AuditCheckStatus = 'pass';
  if (tasksCount === 0 || criteriaList.length === 0 || hasScaleOverlap) {
    assessmentStatus = 'fail';
  } else if (!hasReflection || maxPoints <= 0) {
    assessmentStatus = 'warn';
  }

  checks.push({
    id: 'assessment',
    category: 'assessment',
    title: 'Задания, критерии оценивания, рефлексия и шкала баллов',
    status: assessmentStatus,
    summary: hasScaleOverlap
      ? 'Обнаружено пересечение интервалов в шкале перевода баллов в отметку.'
      : `Заданий рабочего листа: ${tasksCount}, критериев оценивания: ${criteriaList.length} (макс. ${maxPoints} б.), рефлексия: ${hasReflection ? draft.materials.reflection.techniqueName : 'не задана'}.`,
    recommendation:
      assessmentStatus === 'pass'
        ? 'Дидактический пакет, критерии, шкала и рефлексия присутствуют и математически корректны.'
        : 'Заполните задания рабочего листа, критерии оценивания и приём рефлексии на шаге 5.',
    targetStep: 5,
  });

  // 6. Dependent Artifact Freshness
  const stale = getStaleMaterialFlags(draft);
  const freshnessStatus: AuditCheckStatus =
    stale.staleLabels.length > 0 ? 'warn' : 'pass';

  checks.push({
    id: 'freshness',
    category: 'freshness',
    title: 'Синхронность разделов карты (актуальность материалов)',
    status: freshnessStatus,
    summary:
      stale.staleLabels.length > 0
        ? `После изменения целей или этапов могли устареть разделы: ${stale.staleLabels.join(', ')}.`
        : 'Связанные разделы карты (этапы, материалы, презентация) синхронизированы с последними правками.',
    recommendation:
      stale.staleLabels.length > 0
        ? 'Проверьте и при необходимости обновите указанные разделы, чтобы не было расхождений между целями и заданиями.'
        : 'Признаков рассинхронизации между шагами не обнаружено.',
    targetStep: stale.stagesStale ? 4 : 5,
  });

  const passedCount = checks.filter((c) => c.status === 'pass').length;
  const warnCount = checks.filter((c) => c.status === 'warn').length;
  const failCount = checks.filter((c) => c.status === 'fail').length;
  const totalCount = checks.length;

  const status: TechnicalAuditReport['status'] =
    failCount > 0 ? 'has_errors' : warnCount > 0 ? 'needs_review' : 'ready';

  const statusLabel =
    status === 'has_errors'
      ? `Есть критические замечания (${failCount})`
      : status === 'needs_review'
      ? `Технически собрана, есть рекомендации (${warnCount})`
      : 'Все технические проверки пройдены';

  return {
    passedCount,
    warnCount,
    failCount,
    totalCount,
    status,
    statusLabel,
    structureCompliance,
    checks,
  };
}

export function listAllPrimaryTechnologyIds(): PrimaryTechnologyId[] {
  return PRIMARY_TECHNOLOGY_MODELS.map((m) => m.id);
}
