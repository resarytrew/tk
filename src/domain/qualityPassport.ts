import type {
  LessonDraft,
  PrimaryTechnologyId,
  StepId,
} from '../types/lesson';
import {
  computeAlignmentMatrix,
  computeHonestTimingReport,
  ensureNormalizedOutcomes,
  validateGraphIntegrity,
} from './lessonGraph';
import { evaluateStructureCompliance } from '../utils/pedagogicalAudit';
import { calculateGradeScale, calculateMaxRubricPoints } from '../utils/lessonLogic';
import { checkTechnologyCompatibility } from '../data/pedagogicalSkills';

export type QualityLevelId = 'L1' | 'L2' | 'L3' | 'L4';
export type QualityItemStatus = 'pass' | 'warn' | 'critical' | 'overridden' | 'not_checked';

export interface QualityCheckItem {
  id: string;
  level: QualityLevelId;
  title: string;
  status: QualityItemStatus;
  isCriticalBlocker?: boolean;
  summary: string;
  recommendation: string;
  targetStep: StepId;
  authorOverrideRationale?: string;
}

export interface QualityLevelSummary {
  level: QualityLevelId;
  title: string;
  subtitle: string;
  status: QualityItemStatus;
  passCount: number;
  warnCount: number;
  criticalCount: number;
  items: QualityCheckItem[];
}

export interface QualityPassportReport {
  overallStatus: 'ready' | 'needs_revision' | 'blocked_critical';
  overallLabel: string;
  criticalBlockersCount: number;
  levels: QualityLevelSummary[];
  allItems: QualityCheckItem[];
}

const OPEN_PROBLEM_TECHNOLOGIES = new Set<PrimaryTechnologyId>([
  'problem_based_learning_melnikova',
  'problem_based_learning_makhmutov',
  'research_activity',
  'triz_lesson',
  'eureka_lesson',
  'round_table',
]);

// Patterns indicating a predetermined thesis/conclusion forced inside a problem-based lesson goal
const PREDETERMINED_GOAL_PATTERNS = [
  /доказать\s+(?:значимость|величие|правильность|необходимость|правоту|верность|важность)/i,
  /убедиться\s+в\s+(?:правильности|необходимости|величии|значимости)/i,
  /подвести\s+(?:учащихся|учеников)\s+к\s+(?:единственн|мысли\s+о\s+том,\s+что)/i,
  /сформировать\s+убежд[её]нность\s+в\s+(?:единственной|безусловной)/i,
];

function extractGroupCounts(text: string): number[] {
  const matches = Array.from((text ?? '').matchAll(/(\d+)\s*(?:групп[аыу]?|команд[аыу]?)/gi));
  return matches
    .map((m) => parseInt(m[1], 10))
    .filter((n) => Number.isFinite(n) && n >= 2 && n <= 12);
}

/**
 * Evaluates the 4-Level Quality Passport (L1 Structural, L2 Evidence & Normative,
 * L3 Methodological, L4 Practical).
 *
 * Key invariants:
 * 1. L1 Structural Source checks (3 axes, attribution, no reconstruction-as-proof) are STRICTLY
 *    separated from L2 Semantic Claim Verification (EvidenceRecord matchedFragmentVerified + sourceExcerpt).
 * 2. Critical defects CANNOT be masked by passing checks in other levels.
 * 3. Non-critical items honor teacher AuthorOverrides (preserving teacher authorship freedom).
 */
export function evaluateQualityPassport(draft: LessonDraft): QualityPassportReport {
  const overrideMap = new Map(
    (draft.authorOverrides ?? []).map((ov) => [ov.checkId, ov.rationale])
  );

  const applyOverrideIfAllowed = (item: QualityCheckItem): QualityCheckItem => {
    if (item.isCriticalBlocker) return item; // Critical factual/safety defects cannot be silently overridden
    const rationale = overrideMap.get(item.id);
    if (rationale && (item.status === 'warn' || item.status === 'not_checked')) {
      return {
        ...item,
        status: 'overridden',
        authorOverrideRationale: rationale,
      };
    }
    return item;
  };

  const l1Items: QualityCheckItem[] = [];
  const l2Items: QualityCheckItem[] = [];
  const l3Items: QualityCheckItem[] = [];
  const l4Items: QualityCheckItem[] = [];

  // ==========================================================================
  // L1 · СТРУКТУРНАЯ ЦЕЛОСТНОСТЬ (формальная проверка, 0 токенов)
  // ==========================================================================

  // L1.1 Structure & canonical order
  const struct = evaluateStructureCompliance(draft.primaryTechnologyId, draft.stages ?? []);
  l1Items.push(
    applyOverrideIfAllowed({
      id: 'l1_structure_order',
      level: 'L1',
      title: 'Структура и последовательность этапов технологии',
      status:
        (draft.stages?.length ?? 0) === 0
          ? 'critical'
          : !struct.inOrder
          ? 'warn'
          : struct.compliancePercent >= 70
          ? 'pass'
          : 'warn',
      isCriticalBlocker: (draft.stages?.length ?? 0) === 0,
      summary:
        (draft.stages?.length ?? 0) === 0
          ? 'Этапы урока не сформированы.'
          : `Соответствие модели «${struct.technologyName}»: ${struct.matchedCount}/${struct.expectedCount} (${struct.compliancePercent}%), порядок ${struct.inOrder ? 'соблюдён' : `нарушен (инверсий: ${struct.orderViolations})`}.`,
      recommendation:
        'Проверьте последовательность этапов на Шаге 4 или зафиксируйте авторское отступление с обоснованием.',
      targetStep: 4,
    })
  );

  // L1.2 Honest micro-timing & optional tools separation (strictly by stable targetStageId!)
  const timing = computeHonestTimingReport(draft);
  const liveStageIds = new Set((draft.stages ?? []).map((s) => s.id));
  const unallocatedInLessonTools = (draft.materials?.advancedMaterials ?? []).filter(
    (m) =>
      m.integrationMode !== 'optional_extra' &&
      !(m.targetStageId && liveStageIds.has(m.targetStageId))
  );
  l1Items.push(
    applyOverrideIfAllowed({
      id: 'l1_honest_timing',
      level: 'L1',
      title: 'Честный микрохронометраж и границы 45 минут',
      status: timing.isOverloaded
        ? 'critical'
        : timing.stageMismatches.length > 0 ||
          timing.parallelOverflows.length > 0 ||
          unallocatedInLessonTools.length > 0
        ? 'warn'
        : timing.activitiesMinutes === 0
        ? 'critical'
        : 'pass',
      isCriticalBlocker: timing.isOverloaded || timing.activitiesMinutes === 0,
      summary: timing.isOverloaded
        ? `Перегрузка основного сценария на +${timing.overloadMinutes} мин (${timing.activitiesMinutes} из ${timing.targetMinutes} мин). Банк доп. инструментов: +${timing.optionalBankMinutes} мин.`
        : timing.parallelOverflows.length > 0
        ? `Параллельные активности ветвлений (${timing.parallelOverflows.length} шт.) выходят за временное окно базовой активности/этапа.`
        : unallocatedInLessonTools.length > 0
        ? `Основной сценарий укладывается (${timing.activitiesMinutes}/${timing.targetMinutes} мин), но ${unallocatedInLessonTools.length} доп. инструмент(ов) не привязаны к этапу по ID и не вынесены в «Банк вне 45 мин».`
        : `Микроактивности укладываются в ${timing.activitiesMinutes}/${timing.targetMinutes} мин (резерв: ${timing.reserveMinutes} мин; банк вне урока: ${timing.optionalBankMinutes} мин).`,
      recommendation:
        'Привяжите инструменты к этапу по стабильному ID или перенесите их в «Банк на выбор учителя (вне 45 мин)» на Шаге 5; скорректируйте длительность активностей на Шаге 4.',
      targetStep: unallocatedInLessonTools.length > 0 ? 5 : 4,
    })
  );

  // L1.3 Rubric 0-point descriptor, assessedProduct & grade scale math
  const criteria = draft.materials?.criteria ?? [];
  const missingZero = criteria.filter((c) => !(c.levelZero && c.levelZero.trim().length >= 6));
  const missingProduct = criteria.filter(
    (c) => !(c.assessedProduct && c.assessedProduct.trim().length >= 4)
  );
  const maxPoints = calculateMaxRubricPoints(criteria);
  const gradeScale = calculateGradeScale(maxPoints);
  let hasScaleOverlap = false;
  for (let i = 0; i < gradeScale.length; i++) {
    if (gradeScale[i].minPoints > gradeScale[i].maxPoints) hasScaleOverlap = true;
    if (i > 0 && gradeScale[i].maxPoints >= gradeScale[i - 1].minPoints) hasScaleOverlap = true;
  }

  l1Items.push(
    applyOverrideIfAllowed({
      id: 'l1_rubric_zero_and_product',
      level: 'L1',
      title: 'Критерии оценивания: объект оценивания и дескриптор 0 баллов',
      status:
        criteria.length === 0 || hasScaleOverlap
          ? 'critical'
          : missingZero.length > 0 || missingProduct.length > 0
          ? 'warn'
          : 'pass',
      isCriticalBlocker: criteria.length === 0 || hasScaleOverlap,
      summary:
        criteria.length === 0
          ? 'Критерии оценивания не заданы.'
          : missingZero.length > 0 || missingProduct.length > 0
          ? `Критериев: ${criteria.length} (макс. ${maxPoints} б.), но не заполнен дескриптор 0 баллов (${missingZero.length}) или объект оценивания (${missingProduct.length}).`
          : `Все ${criteria.length} критериев имеют конкретный объект оценивания, дескриптор 0 баллов и корректную шкалу (до ${maxPoints} б.).`,
      recommendation:
        'Добавьте объект оценивания и явный дескриптор 0 баллов на Шаге 3 (или в блоке критериев), чтобы пустой ответ не получал 1 балл.',
      targetStep: 3,
    })
  );

  // L1.4 Single-Source-of-Truth Graph Alignment (ID links)
  const matrix = computeAlignmentMatrix(draft);
  const priorityRows = matrix.filter((r) => r.isPriority);
  const unalignedPriority = priorityRows.filter((r) => r.linkStatus === 'unaligned');
  const partialPriority = priorityRows.filter((r) => r.linkStatus === 'partial_link');

  l1Items.push(
    applyOverrideIfAllowed({
      id: 'l1_graph_alignment',
      level: 'L1',
      title: 'Граф дидактических связей по ID (LearningActivity ↔ результаты ↔ критерии)',
      status:
        priorityRows.length === 0
          ? 'critical'
          : unalignedPriority.length > 0
          ? 'warn'
          : partialPriority.length > 0
          ? 'warn'
          : 'pass',
      isCriticalBlocker: priorityRows.length === 0,
      summary:
        priorityRows.length === 0
          ? 'Не выделены приоритетные планируемые результаты урока.'
          : unalignedPriority.length > 0
          ? `Из ${priorityRows.length} приоритетных результатов ${unalignedPriority.length} не связаны по ID с активностями и критериями.`
          : partialPriority.length > 0
          ? `${priorityRows.length - partialPriority.length}/${priorityRows.length} приоритетных результатов полностью связаны по ID; частичная связь у ${partialPriority.length}.`
          : `Все ${priorityRows.length} приоритетных результатов связаны по ID с LearningActivity, продуктами и критериями.`,
      recommendation:
        'Свяжите каждый приоритетный результат R* с доказательством, критерием и активностью на Шагах 3–5.',
      targetStep: 5,
    })
  );

  // L1.4b Referential Integrity of Stable IDs (tasks <-> activities, branches, stages, sources)
  const integrity = validateGraphIntegrity(draft);
  l1Items.push(
    applyOverrideIfAllowed({
      id: 'l1_referential_integrity',
      level: 'L1',
      title: 'Ссылочная целостность стабильных ID графа (задания, активности, ветвления, этапы)',
      status:
        integrity.errorCount > 0
          ? 'critical'
          : integrity.warningCount > 0
          ? 'warn'
          : 'pass',
      isCriticalBlocker: integrity.errorCount > 0,
      summary:
        integrity.errorCount > 0
          ? `Найдено ${integrity.errorCount} нарушений ссылочной целостности: ${integrity.issues
              .filter((i) => i.severity === 'error')
              .slice(0, 2)
              .map((i) => i.message)
              .join(' ')}`
          : integrity.warningCount > 0
          ? `Критических разрывов ID нет, но есть ${integrity.warningCount} предупреждений по привязке ветвлений.`
          : 'Все ссылки между этапами, активностями, заданиями рабочего листа, источниками и ветвлениями валидны по стабильным ID.',
      recommendation:
        'Устраните битые ссылки через единые операции редактирования (перепривязка/отвязка активностей и ветвлений) на Шагах 4–5.',
      targetStep: 4,
    })
  );

  // L1.5 Unified Class Organization (group count & role count consistency)
  const orgGroups = draft.classOrganization?.groupCount ?? 0;
  const stageGroupMentions = (draft.stages ?? []).flatMap((s) =>
    extractGroupCounts(`${s.workForm} ${s.teacherActivity} ${s.studentActivity}`)
  );
  const caseGroupMentions = extractGroupCounts(
    `${draft.materials?.groupActivityTitle ?? ''} ${draft.materials?.groupActivityDescription ?? ''}`
  );
  const roleCardsItem = (draft.materials?.advancedMaterials ?? []).find(
    (m) => m.type === 'role_cards_group'
  );
  const roleCardsCount = roleCardsItem
    ? roleCardsItem.sections.reduce((acc, s) => acc + (s.items?.length ?? 0), 0)
    : 0;

  const detectedCounts = new Set<number>([
    ...(orgGroups >= 2 ? [orgGroups] : []),
    ...stageGroupMentions,
    ...caseGroupMentions,
  ]);
  const groupMismatch = detectedCounts.size > 1;
  const roleMismatch =
    orgGroups >= 2 &&
    roleCardsItem &&
    roleCardsItem.sections.length >= 2 &&
    roleCardsItem.sections.length !== orgGroups &&
    roleCardsCount !== orgGroups;

  l1Items.push(
    applyOverrideIfAllowed({
      id: 'l1_class_organization',
      level: 'L1',
      title: 'Единая модель организации класса (число групп и ролей)',
      status: groupMismatch || roleMismatch ? 'warn' : 'pass',
      summary:
        groupMismatch || roleMismatch
          ? `Обнаружено расхождение числа групп/ролей между моделью класса (${orgGroups || 'не задано'}), сценарием (${stageGroupMentions.join(', ') || '—'}), кейсом (${caseGroupMentions.join(', ') || '—'}) и ролевыми карточками (${roleCardsItem?.sections.length ?? 0}).`
          : orgGroups >= 2
          ? `Единая модель организации класса: ${orgGroups} групп(ы), согласована между сценарием и материалами.`
          : 'Противоречий по количеству групп и ролей не обнаружено.',
      recommendation:
        'Задайте единое число групп и состав ролей в «Модели организации класса» на Шаге 4 и синхронизируйте кейс/карточки.',
      targetStep: 4,
    })
  );

  // L1.6 STRUCTURAL Source Check (STRICTLY separated from L2 Semantic Claim Verification!)
  // Also fixes P0 bug: valueOrientations NEVER counts as a subject source!
  const hasSubjectSourceText =
    (draft.parameters?.textbookParagraph ?? '').trim().length >= 20 ||
    (draft.parameters?.workProgramRequirements ?? '').trim().length >= 20 ||
    (draft.subjectContent?.groundingCitations?.length ?? 0) > 0 ||
    (draft.subjectContent?.evidenceRecords?.length ?? 0) > 0;

  const tasksWithSources = (draft.materials?.worksheetTasks ?? []).filter(
    (t) => Boolean(t.sourceMaterial?.trim() || t.sourceRecord)
  );
  const illegalReconstructionAsProof = tasksWithSources.filter(
    (t) =>
      t.sourceRecord &&
      t.sourceRecord.materialType === 'literary_reconstruction' &&
      t.sourceRecord.allowedUsage === 'factual_evidence'
  );
  const unverifiedAsProof = tasksWithSources.filter(
    (t) =>
      t.sourceRecord &&
      (t.sourceRecord.verificationStatus === 'unverified' ||
        t.sourceRecord.verificationStatus === 'contradicted') &&
      t.sourceRecord.allowedUsage === 'factual_evidence'
  );
  const untypedSources = tasksWithSources.filter(
    (t) => Boolean(t.sourceMaterial?.trim()) && !t.sourceRecord
  );
  // Heuristic catch for reconstructed diary quotes hidden inside untyped sourceMaterial
  const suspiciousReconstructedQuote = tasksWithSources.filter(
    (t) =>
      !t.sourceRecord &&
      /реконструкц|воображаем|предположительн|из\s+дневника/i.test(t.sourceMaterial ?? '')
  );

  const l1SourceCritical =
    illegalReconstructionAsProof.length > 0 ||
    unverifiedAsProof.length > 0 ||
    suspiciousReconstructedQuote.length > 0;

  l1Items.push(
    applyOverrideIfAllowed({
      id: 'l1_sources_structural',
      level: 'L1',
      title: 'Структурная проверка источников (3 оси, атрибуция и запрет реконструкций как доказательств)',
      status: l1SourceCritical
        ? 'critical'
        : !hasSubjectSourceText || untypedSources.length > 0
        ? 'warn'
        : 'pass',
      isCriticalBlocker: l1SourceCritical,
      summary: l1SourceCritical
        ? `Критическая ошибка политики источников: обнаружено использование реконструкции или непроверенной цитаты в роли документального доказательства (${illegalReconstructionAsProof.length + unverifiedAsProof.length + suspiciousReconstructedQuote.length} шт.).`
        : !hasSubjectSourceText
        ? 'Не указаны предметные источники (параграф учебника, ФРП или подтверждённые веб-источники). Ценностные ориентиры не засчитываются за предметный источник.'
        : untypedSources.length > 0
        ? `У ${untypedSources.length} заданий исходный текст не размечен по 3 осям (тип материала / статус проверки / допустимое использование).`
        : `Структура и 3-осевая маркировка источников соблюдены (${tasksWithSources.length} заданий с источниками).`,
      recommendation:
        l1SourceCritical
          ? 'Замените реконструкцию/непроверенную цитату на подтверждённый документ или переведите её в режим «только мотивация / ролевая симуляция» на Шаге 5.'
          : 'Добавьте параграф учебника на Шаге 2 или разметьте источники по 3 осям на Шаге 5.',
      targetStep: l1SourceCritical || untypedSources.length > 0 ? 5 : 2,
    })
  );

  // L1.7 Canonical didactic tools check (Frayer 4 quadrants, open Fishbone, TRIZ contradiction+IKR)
  const advTools = draft.materials?.advancedMaterials ?? [];
  const toolDefects: string[] = [];
  for (const tool of advTools) {
    if (tool.type === 'frayer_model') {
      const fq = tool.frayerQuadrants;
      const hasFour = fq
        ? Boolean(
            fq.definition?.trim() &&
              fq.characteristics?.length > 0 &&
              fq.examples?.length > 0 &&
              fq.nonExamples?.length > 0
          )
        : tool.sections.length >= 4 &&
          tool.sections.some((s) => /контрпример|не относится/i.test(s.heading));
      if (!hasFour) {
        toolDefects.push(`Модель Фрейера «${tool.title}» не содержит 4 канонических квадранта (включая контрпримеры).`);
      }
    }
    if (tool.type === 'fishbone') {
      const fb = tool.fishboneData;
      if (fb && !fb.openStudentPrompt?.trim()) {
        toolDefects.push(`Фишбоун «${tool.title}» не содержит открытого задания для самостоятельного вывода ученика.`);
      }
    }
    if (tool.type === 'triz_system_operator') {
      const td = tool.trizData;
      if (!td || !td.contradiction?.trim() || !td.ikr?.trim()) {
        toolDefects.push(`ТРИЗ «${tool.title}» не фиксирует явное противоречие и ИКР.`);
      }
    }
  }

  l1Items.push(
    applyOverrideIfAllowed({
      id: 'l1_canonical_tools',
      level: 'L1',
      title: 'Каноничность дидактических инструментов (Фрейер 2×2, Фишбоун, ТРИЗ)',
      status: toolDefects.length > 0 ? 'warn' : 'pass',
      summary:
        toolDefects.length > 0
          ? toolDefects.join(' ')
          : advTools.length > 0
          ? `Все ${advTools.length} доп. инструментов соответствуют канонической структуре.`
          : 'Дополнительные инструменты не добавлены (замечаний нет).',
      recommendation:
        'Перегенерируйте или дополните структуру инструмента на Шаге 5.',
      targetStep: 5,
    })
  );

  // ==========================================================================
  // L2 · ДОКАЗАТЕЛЬНАЯ И НОРМАТИВНАЯ ВЕРИФИКАЦИЯ (смысловая проверка)
  // ==========================================================================

  // L2.1 Semantic Claim Verification (EvidenceRecord with excerpt verification — NOT just URL!)
  const evidenceRecords = draft.subjectContent?.evidenceRecords ?? [];
  const contradictedClaims = evidenceRecords.filter(
    (e) => e.verificationStatus === 'contradicted'
  );
  const urlOnlyUnverified = evidenceRecords.filter(
    (e) =>
      !e.matchedFragmentVerified ||
      !e.sourceExcerpt?.trim() ||
      e.verificationStatus === 'unverified'
  );
  const supportedVerified = evidenceRecords.filter(
    (e) =>
      e.verificationStatus === 'supported' &&
      e.matchedFragmentVerified &&
      e.sourceExcerpt.trim().length >= 12
  );

  l2Items.push(
    applyOverrideIfAllowed({
      id: 'l2_semantic_claim_verification',
      level: 'L2',
      title: 'Смысловая верификация утверждений по фрагментам источников (EvidenceRecord)',
      status:
        contradictedClaims.length > 0
          ? 'critical'
          : evidenceRecords.length === 0
          ? 'not_checked'
          : urlOnlyUnverified.length > 0
          ? 'warn'
          : 'pass',
      isCriticalBlocker: contradictedClaims.length > 0,
      summary:
        contradictedClaims.length > 0
          ? `Выявлены противоречивые/опровергнутые фактологические утверждения (${contradictedClaims.length} шт.) — требуется исправление до проведения урока.`
          : evidenceRecords.length === 0
          ? 'Смысловая проверка ключевых фактов и дат по фрагментам источников ещё не запускалась.'
          : urlOnlyUnverified.length > 0
          ? `Подтверждено по конкретным фрагментам: ${supportedVerified.length}/${evidenceRecords.length}; требуют фрагментной сверки (ссылка без подтверждённого отрывка не засчитывается): ${urlOnlyUnverified.length}.`
          : `Все ${supportedVerified.length} ключевых утверждений подтверждены сопоставлением с конкретными фрагментами источников.`,
      recommendation:
        'Запустите «Верификацию фактов по фрагментам» на Шаге 4, чтобы проверить даты, события и персоналии.',
      targetStep: 4,
    })
  );

  // L2.2 Normative Alignment (FOP / FRP / FIPI / VPR)
  const norm = draft.parameters?.normativeAlignment;
  const examRequested = Boolean(draft.parameters?.includeFipi || draft.parameters?.includeVpr);
  const missingExamCodes =
    examRequested &&
    (!norm ||
      (draft.parameters?.includeFipi && (norm.fipiCodes?.length ?? 0) === 0) ||
      (draft.parameters?.includeVpr && (norm.vprTasks?.length ?? 0) === 0));

  l2Items.push(
    applyOverrideIfAllowed({
      id: 'l2_normative_alignment',
      level: 'L2',
      title: 'Нормативная сверка (ФГОС / ФОП / ФРП / ФИПИ / ВПР)',
      status: !norm
        ? 'not_checked'
        : norm.gradeMatchStatus === 'dialogue_needed' && !norm.teacherGradeContext?.trim()
        ? 'warn'
        : missingExamCodes
        ? 'warn'
        : 'pass',
      summary: !norm
        ? 'Автоматическая нормативная сверка с ФОП/ФРП не выполнялась (статус «по ФГОС» не подтверждён).'
        : norm.gradeMatchStatus === 'dialogue_needed' && !norm.teacherGradeContext?.trim()
        ? `По ${norm.documentVersion} тема относится к ${norm.fopGrade} классу (выбран ${draft.parameters.grade} кл.). Зафиксируйте контекст вашей программы в диалоге на Шаге 2.`
        : missingExamCodes
        ? `Нормативная база подключена (${norm.documentVersion}), но для включённых ФИПИ/ВПР не подтверждены конкретные коды/задания.`
        : `Подтверждено: ${norm.documentVersion} (${norm.schoolYear})${
            norm.teacherGradeContext ? ` · контекст учителя: ${norm.teacherGradeContext}` : ''
          }.`,
      recommendation:
        'Выполните нормативную сверку на Шаге 2 и при расхождении класса укажите контекст рабочей программы школы.',
      targetStep: 2,
    })
  );

  // L2.3 Subject Core & ContentScope Synchronization
  const scope = draft.parameters?.contentScope;
  const hasScope = Boolean(
    scope &&
      ((scope.includedConcepts?.length ?? 0) > 0 ||
        (scope.includedFactsOrDates?.length ?? 0) > 0)
  );
  const coreConceptsCount = draft.subjectContent?.keyConcepts?.length ?? 0;
  const coreOutlineCount = draft.subjectContent?.lessonPlanOutline?.length ?? 0;

  l2Items.push(
    applyOverrideIfAllowed({
      id: 'l2_subject_core_scope',
      level: 'L2',
      title: 'Предметное ядро и границы содержания (Шаг 2 → Шаг 4)',
      status:
        coreConceptsCount === 0 || coreOutlineCount === 0
          ? 'critical'
          : !hasScope
          ? 'warn'
          : 'pass',
      isCriticalBlocker: coreConceptsCount === 0 || coreOutlineCount === 0,
      summary:
        coreConceptsCount === 0 || coreOutlineCount === 0
          ? `Предметное ядро не сформировано (понятий: ${coreConceptsCount}, пунктов плана: ${coreOutlineCount}).`
          : !hasScope
          ? `Предметное ядро задано (${coreConceptsCount} понятий), но предварительные границы содержания (что включаем / выносим за 45 мин) на Шаге 2 не зафиксированы.`
          : `Границы содержания (Шаг 2) и предметное ядро (Шаг 4) заполнены: ${coreConceptsCount} понятий, ${coreOutlineCount} пунктов плана.`,
      recommendation:
        'Уточните предварительные границы содержания на Шаге 2 и синхронизируйте предметное ядро на Шаге 4.',
      targetStep: coreConceptsCount === 0 ? 4 : 2,
    })
  );

  // ==========================================================================
  // L3 · МЕТОДИЧЕСКОЕ КАЧЕСТВО
  // ==========================================================================

  // L3.1 Openness of Goal & Problem Question on Problem/Research/TRIZ lessons
  const isOpenTech = OPEN_PROBLEM_TECHNOLOGIES.has(draft.primaryTechnologyId);
  const goalText = `${draft.goals?.mainGoal ?? ''} ${draft.concept?.problemQuestion ?? ''}`;
  const hasPredeterminedGoal =
    isOpenTech && PREDETERMINED_GOAL_PATTERNS.some((re) => re.test(goalText));

  l3Items.push(
    applyOverrideIfAllowed({
      id: 'l3_open_problem_goal',
      level: 'L3',
      title: 'Открытость цели и проблемного вопроса (без предрешённого вывода)',
      status: hasPredeterminedGoal
        ? 'critical'
        : isOpenTech && !(draft.concept?.problemQuestion ?? '').trim()
        ? 'warn'
        : 'pass',
      isCriticalBlocker: hasPredeterminedGoal,
      summary: hasPredeterminedGoal
        ? 'Обнаружено методическое противоречие: на проблемном/исследовательском уроке цель предрешает готовый вывод («доказать значимость / убедиться в правильности»), подменяя самостоятельное мышление ученика.'
        : isOpenTech && !(draft.concept?.problemQuestion ?? '').trim()
        ? 'Для выбранной проблемной/исследовательской технологии не сформулирован открытый проблемный вопрос.'
        : 'Формулировка цели и проблемного вопроса допускает самостоятельное аргументированное исследование учеников.',
      recommendation:
        'Переформулируйте главную цель на Шаге 3 через интеллектуальное действие ученика («сформируют собственную оценку на основе фактов, аргумента и контраргумента»).',
      targetStep: 3,
    })
  );

  // L3.2 Priority Outcomes Load & Technology Compatibility
  const outcomes = ensureNormalizedOutcomes(draft);
  const priorityCount = outcomes.filter((o) => o.isPriority).length;
  const totalOutcomes = outcomes.length;
  const compat = checkTechnologyCompatibility(
    draft.primaryTechnologyId,
    draft.technologies ?? []
  );

  l3Items.push(
    applyOverrideIfAllowed({
      id: 'l3_outcomes_and_tech_fit',
      level: 'L3',
      title: 'Реалистичность числа результатов и совместимость технологий',
      status:
        compat.conflicts.length > 0
          ? 'warn'
          : totalOutcomes > 10 && priorityCount > 6
          ? 'warn'
          : compat.overloadWarning
          ? 'warn'
          : 'pass',
      summary:
        compat.conflicts.length > 0
          ? compat.conflicts.map((c) => c.reason).join(' ')
          : totalOutcomes > 10 && priorityCount > 6
          ? `Заявлено ${totalOutcomes} результатов (${priorityCount} приоритетных) за ${timing.targetMinutes} мин — высокий риск перегрузки.`
          : compat.overloadWarning
          ? compat.overloadWarning
          : `Приоритетных результатов: ${priorityCount} (всего ${totalOutcomes}); конфликтов между выбранными технологиями не выявлено.`,
      recommendation:
        'Выделите 3–5 приоритетных результатов на Шаге 3 и оставьте 1–2 совместимые доп. технологии на Шаге 1/4.',
      targetStep: compat.conflicts.length > 0 ? 1 : 3,
    })
  );

  // L3.3 Deep Semantic AI Audit (Tier 2 — 14 directions)
  const aiAudit = draft.aiAudit;
  l3Items.push(
    applyOverrideIfAllowed({
      id: 'l3_ai_semantic_expertise',
      level: 'L3',
      title: 'Смысловая методическая экспертиза Ауры (14 направлений)',
      status: !aiAudit
        ? 'not_checked'
        : aiAudit.overallVerdict === 'critical'
        ? 'critical'
        : aiAudit.overallVerdict === 'needs_work' || aiAudit.overallVerdict === 'insufficient_data'
        ? 'warn'
        : 'pass',
      isCriticalBlocker: aiAudit?.overallVerdict === 'critical',
      summary: !aiAudit
        ? 'Глубокая смысловая ИИ-экспертиза ещё не запускалась.'
        : aiAudit.executiveSummary || `Вердикт экспертизы: ${aiAudit.overallVerdict}.`,
      recommendation:
        'Запустите полную методическую экспертизу Ауры на Шаге 6 для проверки смысловой глубины и антишаблонности.',
      targetStep: 6,
    })
  );

  // ==========================================================================
  // L4 · ПРАКТИЧЕСКАЯ РЕАЛИЗУЕМОСТЬ В КЛАССЕ
  // ==========================================================================

  // L4.1 Entry Diagnostic, Formative Checkpoints & Adaptive Branches
  const hasEntryDiag = Boolean(draft.entryDiagnostic?.prompt?.trim());
  const checkpointsCount = (draft.formativeCheckpoints ?? []).length;
  const branchesCount = (draft.adaptiveBranches ?? []).length;

  l4Items.push(
    applyOverrideIfAllowed({
      id: 'l4_diagnostics_and_branches',
      level: 'L4',
      title: 'Входная диагностика, формирующие чекпоинты и адаптивные ветви',
      status:
        hasEntryDiag && checkpointsCount > 0 && branchesCount >= 2
          ? 'pass'
          : hasEntryDiag || checkpointsCount > 0 || branchesCount > 0
          ? 'warn'
          : 'not_checked',
      summary: `Входная диагностика: ${hasEntryDiag ? 'задана' : 'нет'} · Формирующих чекпоинтов: ${checkpointsCount} · Адаптивных ветвей сценария: ${branchesCount}.`,
      recommendation:
        'Добавьте входную диагностику и чекпоинты на Шаге 3, а адаптивные ветви (поддержка / углубление / дефицит времени) — на Шаге 4.',
      targetStep: !hasEntryDiag ? 3 : 4,
    })
  );

  // L4.2 Lesson Rehearsal Simulation
  const hasRehearsal = Boolean(
    draft.rehearsal && (draft.rehearsal.scenarios?.length ?? 0) >= 4
  );
  l4Items.push(
    applyOverrideIfAllowed({
      id: 'l4_rehearsal_simulation',
      level: 'L4',
      title: 'Репетиция урока (симуляция 4 сценариев поведения класса)',
      status: hasRehearsal ? 'pass' : 'not_checked',
      summary: hasRehearsal
        ? `Проведена репетиция по 4 сценариям, выявлено вероятных заблуждений: ${draft.rehearsal?.commonMisconceptions?.length ?? 0}.`
        : 'Симуляция «Репетиция урока» ещё не запускалась.',
      recommendation:
        'Откройте вкладку «Репетиция урока» на Шаге 5, чтобы заранее подготовить наводящие вопросы и план на случай нехватки времени.',
      targetStep: 5,
    })
  );

  const buildSummary = (
    level: QualityLevelId,
    title: string,
    subtitle: string,
    items: QualityCheckItem[]
  ): QualityLevelSummary => {
    const criticalCount = items.filter((i) => i.status === 'critical').length;
    const warnCount = items.filter((i) => i.status === 'warn').length;
    const passCount = items.filter(
      (i) => i.status === 'pass' || i.status === 'overridden'
    ).length;
    const allNotChecked = items.every((i) => i.status === 'not_checked');

    const status: QualityItemStatus =
      criticalCount > 0
        ? 'critical'
        : warnCount > 0
        ? 'warn'
        : allNotChecked
        ? 'not_checked'
        : 'pass';

    return { level, title, subtitle, status, passCount, warnCount, criticalCount, items };
  };

  const levels: QualityLevelSummary[] = [
    buildSummary(
      'L1',
      'L1 · Структурная целостность',
      'Формальные проверки (0 токенов): граф ID, хронометраж, 0-балльный рубрикатор, группы, 3 оси источников',
      l1Items
    ),
    buildSummary(
      'L2',
      'L2 · Доказательность и нормативы',
      'Смысловая верификация утверждений по фрагментам источников (EvidenceRecord) и сверка ФОП/ФРП/ФИПИ',
      l2Items
    ),
    buildSummary(
      'L3',
      'L3 · Методическое качество',
      'Открытость проблемы, глубина заданий, совместимость технологий и 14-критериальная экспертиза Ауры',
      l3Items
    ),
    buildSummary(
      'L4',
      'L4 · Практическая реализуемость',
      'Входная диагностика, формирующие чекпоинты, адаптивные ветви и симуляция «Репетиция урока»',
      l4Items
    ),
  ];

  const allItems = levels.flatMap((l) => l.items);
  const criticalBlockersCount = allItems.filter((i) => i.status === 'critical').length;
  const warnTotal = allItems.filter((i) => i.status === 'warn').length;

  const overallStatus: QualityPassportReport['overallStatus'] =
    criticalBlockersCount > 0
      ? 'blocked_critical'
      : warnTotal > 0
      ? 'needs_revision'
      : 'ready';

  const overallLabel =
    overallStatus === 'blocked_critical'
      ? `Есть критические блокеры (${criticalBlockersCount}) — не компенсируются другими уровнями`
      : overallStatus === 'needs_revision'
      ? `Требует методических уточнений (${warnTotal})`
      : 'Паспорт качества подтверждён';

  return {
    overallStatus,
    overallLabel,
    criticalBlockersCount,
    levels,
    allItems,
  };
}
