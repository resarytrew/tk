import {
  COMMUNICATION_TONES,
  KEY_FOCUSES,
  PEDAGOGICAL_STYLES,
  PEDAGOGICAL_TECHNOLOGIES,
} from '../data/catalogs';
import { getPrimaryTechnologyById } from '../data/pedagogicalModels';
import {
  computeAlignmentMatrix,
  computeHonestTimingReport,
} from '../domain/lessonGraph';
import { evaluateQualityPassport } from '../domain/qualityPassport';
import type { LessonDraft, PeerReviewAnnotation, SourceRecord } from '../types/lesson';
import {
  calculateGradeScale,
  calculateMaxRubricPoints,
  calculateTotalDuration,
} from './lessonLogic';

function joinOrDash(items?: string[], sep = '; '): string {
  const clean = (items ?? []).map((s) => s.trim()).filter(Boolean);
  return clean.length > 0 ? clean.join(sep) : '—';
}

const SOURCE_TYPE_LABELS: Record<SourceRecord['materialType'], string> = {
  authentic_document: 'Подлинный документ',
  adapted_document: 'Адаптированный источник',
  scholarly_interpretation: 'Научная / учебная интерпретация',
  literary_reconstruction: 'Художественная / учебная реконструкция',
};

const SOURCE_USAGE_LABELS: Record<SourceRecord['allowedUsage'], string> = {
  factual_evidence: 'Фактическое доказательство',
  context: 'Контекст',
  motivation: 'Мотивация / проблематизация',
  role_simulation: 'Ролевая симуляция',
};

export function formatSourceAttributionLine(src?: SourceRecord): string {
  if (!src) return '';
  const parts = [
    SOURCE_TYPE_LABELS[src.materialType] ?? src.materialType,
    src.attribution || src.title,
    `Назначение: ${SOURCE_USAGE_LABELS[src.allowedUsage] ?? src.allowedUsage}`,
  ].filter(Boolean);
  return parts.join(' · ');
}

/**
 * Export 1: Full Teacher Technological Map (Markdown)
 */
export function formatLessonMapAsMarkdown(draft: LessonDraft): string {
  const primaryTech = getPrimaryTechnologyById(draft.primaryTechnologyId);
  const styleTitle =
    PEDAGOGICAL_STYLES.find((s) => s.id === draft.agent.style)?.title ?? draft.agent.style;
  const toneTitle =
    COMMUNICATION_TONES.find((t) => t.id === draft.agent.tone)?.title ?? draft.agent.tone;
  const focusTitle =
    KEY_FOCUSES.find((f) => f.id === draft.agent.focus)?.title ?? draft.agent.focus;
  const techTitles = (draft.technologies ?? [])
    .map((id) => PEDAGOGICAL_TECHNOLOGIES.find((t) => t.id === id)?.name ?? id)
    .filter(Boolean);

  const totalMinutes = calculateTotalDuration(draft.stages);
  const maxPoints = calculateMaxRubricPoints(draft.materials.criteria);
  const gradeScale = calculateGradeScale(maxPoints);
  const timing = computeHonestTimingReport(draft);
  const matrix = computeAlignmentMatrix(draft);
  const passport = evaluateQualityPassport(draft);

  const lines: string[] = [];

  lines.push(`# Технологическая карта урока: ${draft.parameters.topic || 'Тема не указана'}`);
  lines.push('');
  lines.push('## 1. Паспорт урока и нормативная сверка');
  lines.push(`- **Предмет:** ${draft.subject || '—'}`);
  lines.push(`- **Класс / ФГОС:** ${draft.parameters.grade || '—'} класс (${draft.parameters.fgosLevel})`);
  lines.push(`- **Длительность:** ${draft.parameters.durationMinutes} мин (сумма этапов: ${totalMinutes} мин; честная сумма активностей: ${timing.activitiesMinutes} мин)`);
  lines.push(`- **Уровень изучения:** ${draft.parameters.level === 'advanced' ? 'Продвинутый' : 'Базовый'}`);
  lines.push(`- **Тип урока по ФГОС:** ${draft.fgosExtras.lessonType || '—'}`);
  lines.push(`- **УМК:** ${draft.parameters.umk || '—'}`);
  lines.push(`- **Ведущая технология:** ${primaryTech.name}`);
  lines.push(`- **Дополнительные технологии:** ${joinOrDash(techTitles, ', ')}`);
  lines.push(
    `- **Профиль AI-агента:** ${styleTitle} стиль · ${toneTitle} тон · Фокус: ${focusTitle}${
      draft.agent.credo ? ` · Кредо: «${draft.agent.credo}»` : ''
    }`
  );
  const norm = draft.parameters.normativeAlignment;
  if (norm) {
    lines.push(
      `- **Нормативная сверка (${norm.schoolYear}):** ${norm.standardName} (${norm.documentVersion}) · Раздел ФРП: ${norm.frpSection || '—'}`
    );
    if (norm.fipiCodes.length > 0) {
      lines.push(`- **Коды ФИПИ:** ${norm.fipiCodes.join('; ')}`);
    }
    if (norm.vprTasks.length > 0) {
      lines.push(`- **Ориентиры ВПР:** ${norm.vprTasks.join('; ')}`);
    }
    if (norm.teacherGradeContext) {
      lines.push(`- **Авторский контекст класса:** ${norm.teacherGradeContext}`);
    }
  }
  if (draft.parameters.inclusiveClass) {
    lines.push(
      `- **Инклюзивный класс:** Да${draft.parameters.inclusiveNotes ? ` (${draft.parameters.inclusiveNotes})` : ''}`
    );
  }
  if (draft.parameters.includeFipi || draft.parameters.includeVpr) {
    lines.push(
      `- **Экзаменационные ориентиры:** ${[
        draft.parameters.includeFipi ? 'ФИПИ (ОГЭ/ЕГЭ)' : '',
        draft.parameters.includeVpr ? 'ВПР' : '',
      ]
        .filter(Boolean)
        .join(', ')}`
    );
  }
  lines.push(`- **Сверхзадача (воспитательный идеал):** ${draft.parameters.superObjective || '—'}`);
  if (draft.parameters.valueOrientations?.trim()) {
    lines.push(`- **Ценностные ориентиры (ФОП):** ${draft.parameters.valueOrientations.trim()}`);
  }
  if (draft.parameters.workProgramRequirements?.trim()) {
    lines.push(`- **Требования рабочей программы (ФРП):** ${draft.parameters.workProgramRequirements.trim()}`);
  }
  if (draft.parameters.textbookParagraph?.trim()) {
    lines.push(`- **Опора на параграф учебника:** ${draft.parameters.textbookParagraph.trim()}`);
  }
  lines.push(
    `- **Оборудование и ЦОР:** ${joinOrDash([
      ...(draft.fgosExtras.equipment ?? []),
      ...(draft.fgosExtras.digitalResources ?? []),
    ])}`
  );
  if (draft.fgosExtras.interdisciplinaryLinks?.trim()) {
    lines.push(`- **Межпредметные связи:** ${draft.fgosExtras.interdisciplinaryLinks.trim()}`);
  }

  const scope = draft.parameters.contentScope;
  if (
    scope &&
    (scope.includedConcepts.length > 0 || scope.excludedOutOfScope.length > 0)
  ) {
    lines.push('');
    lines.push('## 1Б. Предварительное предметное ядро и границы содержания (45 мин)');
    lines.push(`- **Включаем в урок (понятия):** ${joinOrDash(scope.includedConcepts, ', ')}`);
    if (scope.includedFactsOrDates.length > 0) {
      lines.push(`- **Включаем факты / даты / законы:** ${joinOrDash(scope.includedFactsOrDates)}`);
    }
    if (scope.excludedOutOfScope.length > 0) {
      lines.push(`- **Осознанно выносим за рамки урока:** ${joinOrDash(scope.excludedOutOfScope)}`);
    }
    if (scope.scopeNotes) {
      lines.push(`- **Методическое пояснение по объёму:** ${scope.scopeNotes}`);
    }
  }

  lines.push('');
  lines.push('## 2. Целевое ядро, концепция (UbD) и расширенный обратный дизайн');
  lines.push(`- **Главная цель (SMART):** ${draft.goals.mainGoal || '—'}`);
  lines.push(`- **Образовательная задача:** ${draft.goals.educationalTask || '—'}`);
  lines.push(`- **Развивающая задача:** ${draft.goals.developmentalTask || '—'}`);
  lines.push(`- **Воспитательная задача:** ${draft.goals.upbringingTask || '—'}`);
  if (
    draft.concept?.lessonMetaphor ||
    draft.concept?.mainConflict ||
    draft.concept?.problemQuestion ||
    draft.concept?.bigIdea
  ) {
    lines.push(`- **Метафора / образ урока:** ${draft.concept.lessonMetaphor || '—'}`);
    lines.push(`- **Главное противоречие:** ${draft.concept.mainConflict || '—'}`);
    lines.push(`- **Проблемный вопрос:** ${draft.concept.problemQuestion || '—'}`);
    lines.push(`- **Большая идея (UbD):** ${draft.concept.bigIdea || '—'}`);
  }
  lines.push(`- **Предметные результаты:** ${joinOrDash(draft.goals.subjectResults)}`);
  lines.push(`- **Познавательные УУД:** ${joinOrDash(draft.goals.cognitiveUud)}`);
  lines.push(`- **Регулятивные УУД:** ${joinOrDash(draft.goals.regulatoryUud)}`);
  lines.push(`- **Коммуникативные УУД:** ${joinOrDash(draft.goals.communicativeUud)}`);
  lines.push(`- **Личностные результаты:** ${joinOrDash(draft.goals.personalResults)}`);

  if (draft.entryDiagnostic?.prompt) {
    lines.push(
      `- **Исходная диагностика (${draft.entryDiagnostic.minutes} мин):** ${draft.entryDiagnostic.prompt} (Сигналы: ${draft.entryDiagnostic.expectedSignals || '—'})`
    );
  }
  if ((draft.learningEvidences ?? []).length > 0) {
    lines.push('- **Доказательства обучения:**');
    (draft.learningEvidences ?? []).forEach((ev) => {
      lines.push(`  - [${ev.id}] ${ev.productTitle} — ${ev.cognitiveAction}: ${ev.description}`);
    });
  }
  if ((draft.formativeCheckpoints ?? []).length > 0) {
    lines.push('- **Точки промежуточного формирующего оценивания:**');
    (draft.formativeCheckpoints ?? []).forEach((cp) => {
      lines.push(
        `  - [${cp.id}] ${cp.checkMethod} (Успех: ${cp.successIndicator}; Триггер адаптации: ${cp.adjustmentTrigger})`
      );
    });
  }

  if (
    (draft.subjectContent?.keyConcepts ?? []).length > 0 ||
    (draft.subjectContent?.lessonPlanOutline ?? []).length > 0
  ) {
    lines.push('');
    lines.push('## 3. Предметное ядро и реестр доказательств фактов');
    lines.push(`- **Ключевые понятия:** ${joinOrDash(draft.subjectContent.keyConcepts, ', ')}`);
    if ((draft.subjectContent.keyPersonalities ?? []).length > 0) {
      lines.push(`- **Персоналии:** ${joinOrDash(draft.subjectContent.keyPersonalities)}`);
    }
    if ((draft.subjectContent.keyDates ?? []).length > 0) {
      lines.push(`- **Ключевые даты / законы / вехи:** ${joinOrDash(draft.subjectContent.keyDates)}`);
    }
    if ((draft.subjectContent.lessonPlanOutline ?? []).length > 0) {
      lines.push('- **План изучения содержания:**');
      draft.subjectContent.lessonPlanOutline.forEach((item) => lines.push(`  - ${item}`));
    }
    if ((draft.subjectContent.validatorNotes ?? []).length > 0) {
      lines.push(`- **Методические предупреждения:** ${joinOrDash(draft.subjectContent.validatorNotes)}`);
    }
    if ((draft.subjectContent.evidenceRecords ?? []).length > 0) {
      lines.push('- **Реестр фрагментной верификации фактов:**');
      draft.subjectContent.evidenceRecords!.forEach((ev) => {
        lines.push(
          `  - [${ev.verificationStatus}${ev.matchedFragmentVerified ? ', фрагмент подтверждён' : ''}] ${ev.claim} — ${ev.sourceAttribution}${ev.sourceExcerpt ? ` («${ev.sourceExcerpt}»)` : ''}`
        );
      });
    }
  }

  lines.push('');
  lines.push('## 4. Ход урока (этапы, активности и адаптивные ветви)');
  if (draft.classOrganization) {
    lines.push(
      `- **Единая модель организации класса:** ${draft.classOrganization.primaryWorkForm}${
        draft.classOrganization.groupCount ? ` (${draft.classOrganization.groupCount} групп)` : ''
      }${draft.classOrganization.roles.length > 0 ? ` · Роли: ${draft.classOrganization.roles.join(', ')}` : ''}`
    );
    lines.push('');
  }
  if (draft.stages.length === 0) {
    lines.push('_Этапы урока не заполнены._');
  } else {
    draft.stages.forEach((stage, idx) => {
      lines.push(`### ${stage.title || `Этап ${idx + 1}`} (${stage.durationMinutes} мин)`);
      if (stage.stageGoal?.trim()) {
        lines.push(`- **Цель этапа:** ${stage.stageGoal.trim()}`);
      }
      lines.push(`- **Метод / форма работы:** ${stage.methodUsed || '—'} · ${stage.workForm || '—'}`);
      lines.push(`- **Деятельность учителя:** ${stage.teacherActivity || '—'}`);
      lines.push(`- **Деятельность обучающихся:** ${stage.studentActivity || '—'}`);
      lines.push(`- **Формируемые УУД:** ${stage.uudFormed || '—'}`);
      lines.push(`- **Ожидаемый результат этапа:** ${stage.expectedOutcome || '—'}`);
      const stageActs = (draft.learningActivities ?? []).filter((a) => a.stageId === stage.id);
      if (stageActs.length > 0) {
        lines.push('- **Учебные активности этапа:**');
        stageActs.forEach((a) => {
          lines.push(
            `  - [${a.id} · ${a.minutes} мин · ${a.kind}] ${a.title} — Ученик: ${a.studentCognitiveAction || '—'}`
          );
        });
      }
      lines.push('');
    });
  }

  if ((draft.adaptiveBranches ?? []).length > 0) {
    lines.push('### Адаптивные ветви сценария');
    draft.adaptiveBranches!.forEach((b) => {
      lines.push(
        `- **[${b.branchMode} · ось: ${b.differentiationAxis} · триггер: ${b.triggerCondition}]** ${b.adaptationPlan}`
      );
    });
    lines.push('');
  }

  lines.push('## 5. Дидактические материалы, оценивание и рефлексия');
  if (draft.materials.worksheetTasks.length > 0) {
    lines.push('### Задания рабочего листа (версия учителя с ключами)');
    draft.materials.worksheetTasks.forEach((task, idx) => {
      lines.push(`${idx + 1}. **[${task.level}] ${task.title}**`);
      if (task.sourceRecord) {
        lines.push(`   - Атрибуция источника: ${formatSourceAttributionLine(task.sourceRecord)}`);
      }
      lines.push(`   - Инструкция: ${task.instruction || '—'}`);
      if (task.sourceMaterial?.trim()) {
        lines.push(`   - Исходный материал: ${task.sourceMaterial.trim()}`);
      }
      if (task.studentResponseFormat?.trim()) {
        lines.push(`   - Формат ответа ученика: ${task.studentResponseFormat.trim()}`);
      }
      if (task.answerHint?.trim()) {
        lines.push(`   - Эталон / ключ: ${task.answerHint.trim()}`);
      }
    });
    lines.push('');
  }

  if (draft.materials.groupActivityTitle || draft.materials.groupActivityDescription) {
    lines.push(`### Групповая / практическая активность: ${draft.materials.groupActivityTitle || '—'}`);
    lines.push(draft.materials.groupActivityDescription || '—');
    lines.push('');
  }

  if (draft.materials.glossary.length > 0) {
    lines.push('### Глоссарий');
    draft.materials.glossary.forEach((g) => {
      lines.push(`- **${g.term}** — ${g.definition}`);
    });
    lines.push('');
  }

  if (draft.materials.miniQuiz.length > 0) {
    lines.push('### Экспресс-проверка');
    draft.materials.miniQuiz.forEach((q, idx) => {
      lines.push(`${idx + 1}. ${q.question}`);
      if (q.options.length > 0) {
        lines.push(`   - Варианты: ${q.options.join(' | ')}`);
      }
      lines.push(`   - Верный ответ: ${q.correctAnswer || '—'}`);
    });
    lines.push('');
  }

  if ((draft.materials.advancedMaterials ?? []).length > 0) {
    lines.push('### Дополнительные дидактические инструменты');
    draft.materials.advancedMaterials.forEach((item) => {
      lines.push(
        `#### ${item.title} (${item.integrationMode === 'in_lesson' ? 'Встроено в урок' : 'Банк вне 45 мин'})`
      );
      if (item.summary) lines.push(item.summary);
      if (item.frayerQuadrants) {
        lines.push(`- **Определение (${item.frayerQuadrants.term}):** ${item.frayerQuadrants.definition}`);
        lines.push(`- **Существенные признаки:** ${joinOrDash(item.frayerQuadrants.characteristics)}`);
        lines.push(`- **Примеры:** ${joinOrDash(item.frayerQuadrants.examples)}`);
        lines.push(`- **Не-примеры:** ${joinOrDash(item.frayerQuadrants.nonExamples)}`);
      }
      if (item.fishboneData) {
        lines.push(`- **Проблема (голова):** ${item.fishboneData.problem}`);
        lines.push(`- **Причины:** ${joinOrDash(item.fishboneData.causes)}`);
        lines.push(`- **Факты:** ${joinOrDash(item.fishboneData.facts)}`);
        lines.push(`- **Открытый вопрос ученику (хвост):** ${item.fishboneData.openStudentPrompt}`);
        lines.push(`- _Ориентир вывода для учителя:_ ${item.fishboneData.teacherModelConclusion}`);
      }
      if (item.trizData) {
        lines.push(`- **Противоречие (ТРИЗ):** ${item.trizData.contradiction}`);
        lines.push(`- **ИКР:** ${item.trizData.ikr}`);
        lines.push(`- **Ресурсы:** ${joinOrDash(item.trizData.resources)}`);
        lines.push(`- **Приём разрешения:** ${item.trizData.resolutionPrinciple}`);
      }
      item.sections.forEach((sec) => {
        lines.push(`- **${sec.heading}:** ${sec.items.join('; ')}`);
      });
      if (item.teacherAnswerKey) {
        lines.push(`- _Ключ учителя:_ ${item.teacherAnswerKey}`);
      }
      if (item.teacherGuide) {
        lines.push(`- _Методичка учителю:_ ${item.teacherGuide}`);
      }
    });
    lines.push('');
  }

  if (draft.materials.criteria.length > 0) {
    lines.push(`### Критерии оценивания (максимум ${maxPoints} б.)`);
    lines.push(
      `Шкала перевода: ${gradeScale.map((b) => `${b.grade}: ${b.minPoints}–${b.maxPoints} б.`).join(' · ')}`
    );
    draft.materials.criteria.forEach((c) => {
      lines.push(
        `- **${c.criterion}**${c.assessedProduct ? ` [Продукт: ${c.assessedProduct}]` : ''} (до ${c.maxPoints} б.): Высокий — ${c.levelHigh}; Базовый — ${c.levelMedium}; Начальный — ${c.levelLow}${c.levelZero ? `; 0 баллов — ${c.levelZero}` : ''}`
      );
    });
    lines.push('');
  }

  lines.push(`### Рефлексия: ${draft.materials.reflection.techniqueName || '—'}`);
  if (draft.materials.reflection.format) {
    lines.push(`- Формат: ${draft.materials.reflection.format}`);
  }
  if (draft.materials.reflection.prompts.length > 0) {
    draft.materials.reflection.prompts.forEach((p) => lines.push(`- ${p}`));
  }
  if (draft.materials.reflection.teacherNote) {
    lines.push(`- Заметка учителю: ${draft.materials.reflection.teacherNote}`);
  }
  lines.push('');

  lines.push('### Домашнее задание');
  lines.push(`- **Базовое:** ${draft.materials.homeworkBasic || '—'}`);
  lines.push(`- **Творческое:** ${draft.materials.homeworkCreative || '—'}`);

  if (matrix.length > 0) {
    lines.push('');
    lines.push('## 5Б. Вычисляемая матрица согласованности (по ID)');
    matrix.forEach((row) => {
      lines.push(
        `- **${row.outcomeId}** (${row.outcomeText}): Активности [${row.activities.map((a) => a.id).join(', ') || '—'}] · Задания [${row.tasks.map((t) => t.id).join(', ') || '—'}] · Критерии [${row.criteria.map((c) => c.id).join(', ') || '—'}] · Статус: ${row.linkStatus}`
      );
    });
  }

  lines.push('');
  lines.push('## 6. Паспорт качества (4 уровня L1–L4) и методическое заключение');
  lines.push(`- **Статус Паспорта качества:** ${passport.overallStatus} (${passport.overallLabel})`);
  lines.push(`- **Критических блокеров:** ${passport.criticalBlockersCount}`);
  if (draft.fgosExtras.methodologicalSummary?.trim()) {
    lines.push(draft.fgosExtras.methodologicalSummary.trim());
  }

  const stageReviews = Object.values(draft.expertReviews ?? {}).filter(Boolean);
  if (stageReviews.length > 0) {
    lines.push('');
    lines.push('## 7. Поэтапная методическая экспертиза (решения педагога)');
    stageReviews.forEach((rev) => {
      if (!rev) return;
      const decision =
        rev.teacherDecision === 'accepted'
          ? 'согласовано педагогом'
          : rev.teacherDecision === 'keep_own'
          ? 'сохранена авторская формулировка'
          : 'ожидает решения';
      lines.push(`- **${rev.target}** (${rev.verdict}; ${decision}): ${rev.summary}`);
    });
  }

  return lines.join('\n');
}

/**
 * Export 2: CLEAN Student Worksheet (Markdown)
 * STRICT INVARIANT: ZERO teacher keys (never emits answerHint, correctAnswer,
 * teacherAnswerKey, teacherModelConclusion, teacherGuide, or teacherNote).
 */
export function formatStudentWorksheetAsMarkdown(draft: LessonDraft): string {
  const lines: string[] = [];
  lines.push(`# Рабочий лист ученика: ${draft.parameters.topic || 'Урок'}`);
  lines.push(`**Предмет:** ${draft.subject || '—'} · **Класс:** ${draft.parameters.grade || '—'}`);
  lines.push('**Имя, фамилия:** ___________________________ **Дата:** ______________');
  lines.push('');

  if (draft.concept?.problemQuestion?.trim()) {
    lines.push(`> **Главный вопрос урока:** ${draft.concept.problemQuestion.trim()}`);
    lines.push('');
  }

  if (draft.entryDiagnostic?.prompt?.trim()) {
    lines.push('## Разминка в начале урока');
    lines.push(draft.entryDiagnostic.prompt.trim());
    lines.push('');
  }

  if (draft.materials.worksheetTasks.length > 0) {
    lines.push('## Задания для работы на уроке');
    draft.materials.worksheetTasks.forEach((task, idx) => {
      lines.push(`### Задание ${idx + 1}. ${task.title} [${task.level}]`);
      if (task.sourceRecord) {
        lines.push(`_Источник: ${formatSourceAttributionLine(task.sourceRecord)}_`);
      }
      if (task.sourceMaterial?.trim()) {
        lines.push('');
        lines.push(task.sourceMaterial.trim());
        lines.push('');
      }
      lines.push(`**Задание:** ${task.instruction || '—'}`);
      if (task.studentResponseFormat?.trim()) {
        lines.push(`**Как оформить ответ:** ${task.studentResponseFormat.trim()}`);
      }
      lines.push('');
      lines.push('Место для ответа: ________________________________________________');
      lines.push('__________________________________________________________________');
      lines.push('');
    });
  }

  if (draft.materials.groupActivityTitle || draft.materials.groupActivityDescription) {
    lines.push(`## Практическая / групповая работа: ${draft.materials.groupActivityTitle || ''}`);
    lines.push(draft.materials.groupActivityDescription || '—');
    lines.push('');
  }

  const inLessonAdvanced = (draft.materials.advancedMaterials ?? []).filter(
    (m) => m.integrationMode !== 'optional_extra'
  );
  if (inLessonAdvanced.length > 0) {
    lines.push('## Инструменты анализа и схемы');
    inLessonAdvanced.forEach((item) => {
      lines.push(`### ${item.title}`);
      if (item.studentPromptOnly?.trim()) {
        lines.push(item.studentPromptOnly.trim());
      } else if (item.summary?.trim()) {
        lines.push(item.summary.trim());
      }
      if (item.frayerQuadrants) {
        lines.push(`- **Понятие:** ${item.frayerQuadrants.term}`);
        lines.push('- **1. Определение своими словами:** _______________________________');
        lines.push('- **2. Существенные признаки:** ____________________________________');
        lines.push('- **3. Примеры:** __________________________________________________');
        lines.push('- **4. Не-примеры (что НЕ относится):** ____________________________');
      } else if (item.fishboneData) {
        lines.push(`- **Проблема (голова):** ${item.fishboneData.problem}`);
        if (item.fishboneData.causes.length > 0) {
          lines.push(`- **Причины для анализа:** ${item.fishboneData.causes.join('; ')}`);
        }
        if (item.fishboneData.facts.length > 0) {
          lines.push(`- **Факты:** ${item.fishboneData.facts.join('; ')}`);
        }
        lines.push(`- **Твой вывод (хвост):** ${item.fishboneData.openStudentPrompt || 'Сформулируй и обоснуй свой вывод:'}`);
        lines.push('  ________________________________________________________________');
      } else if (item.trizData) {
        lines.push(`- **Противоречие:** ${item.trizData.contradiction}`);
        lines.push(`- **Идеальный конечный результат (ИКР):** ${item.trizData.ikr}`);
        if (item.trizData.resources.length > 0) {
          lines.push(`- **Доступные ресурсы:** ${item.trizData.resources.join('; ')}`);
        }
        lines.push('- **Твоё решение:** ______________________________________________');
      } else {
        item.sections.forEach((sec) => {
          lines.push(`- **${sec.heading}:** ${sec.items.join('; ')}`);
        });
      }
      lines.push('');
    });
  }

  if (draft.materials.glossary.length > 0) {
    lines.push('## Словарь ключевых понятий');
    draft.materials.glossary.forEach((g) => {
      lines.push(`- **${g.term}** — ${g.definition}`);
    });
    lines.push('');
  }

  if (draft.materials.miniQuiz.length > 0) {
    lines.push('## Проверь себя');
    draft.materials.miniQuiz.forEach((q, idx) => {
      lines.push(`${idx + 1}. ${q.question}`);
      q.options.forEach((opt, oIdx) => {
        lines.push(`   ${String.fromCharCode(65 + oIdx)}) ${opt}`);
      });
    });
    lines.push('');
  }

  if (draft.materials.reflection.prompts.length > 0) {
    lines.push(`## Рефлексия (${draft.materials.reflection.techniqueName || 'Итог урока'})`);
    draft.materials.reflection.prompts.forEach((p) => {
      lines.push(`- ${p} ____________________________________________________`);
    });
    lines.push('');
  }

  lines.push('## Домашнее задание');
  lines.push(`- **Обязательное (базовое):** ${draft.materials.homeworkBasic || '—'}`);
  if (draft.materials.homeworkCreative?.trim()) {
    lines.push(`- **По желанию (творческое):** ${draft.materials.homeworkCreative.trim()}`);
  }

  return lines.join('\n');
}

export interface PeerReviewPackage {
  packageVersion: string;
  exportedAt: string;
  lessonId: string;
  revisionId: number;
  subject: string;
  grade: string;
  topic: string;
  lessonSnapshot: LessonDraft;
  annotations: PeerReviewAnnotation[];
}

/**
 * Export 5: Peer Review JSON package for methodologist / colleague review
 */
export function exportPeerReviewPackageJson(draft: LessonDraft): string {
  const pkg: PeerReviewPackage = {
    packageVersion: '1.0',
    exportedAt: new Date().toISOString(),
    lessonId: draft.id,
    revisionId: draft.revisionId ?? 1,
    subject: draft.subject,
    grade: draft.parameters.grade,
    topic: draft.parameters.topic,
    lessonSnapshot: draft,
    annotations: draft.reviewAnnotations ?? [],
  };
  return JSON.stringify(pkg, null, 2);
}

/**
 * Import & validate peer review annotations JSON (from a colleague / methodologist)
 */
export function parsePeerReviewPackageJson(raw: string): {
  annotations: PeerReviewAnnotation[];
  lessonId?: string;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Файл рецензии повреждён: некорректный JSON.');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Некорректный формат пакета рецензирования.');
  }
  const obj = parsed as Record<string, unknown>;
  const rawList = Array.isArray(obj.annotations)
    ? obj.annotations
    : Array.isArray(parsed)
    ? parsed
    : [];

  const allowedStatuses = new Set<PeerReviewAnnotation['status']>([
    'open',
    'resolved',
    'author_kept',
  ]);
  const allowedRoles = new Set<PeerReviewAnnotation['authorRole']>([
    'Методист',
    'Наставник',
    'Коллега',
    'Автор',
  ]);

  const annotations: PeerReviewAnnotation[] = rawList
    .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object'))
    .map((a, idx) => ({
      id: typeof a.id === 'string' && a.id.trim() ? a.id.trim() : `peer-${Date.now()}-${idx + 1}`,
      authorName:
        typeof a.authorName === 'string' && a.authorName.trim()
          ? a.authorName.trim()
          : 'Коллега-методист',
      authorRole: allowedRoles.has(a.authorRole as PeerReviewAnnotation['authorRole'])
        ? (a.authorRole as PeerReviewAnnotation['authorRole'])
        : 'Методист',
      section:
        typeof a.section === 'string' && a.section.trim()
          ? a.section.trim()
          : typeof a.targetSection === 'string' && a.targetSection.trim()
          ? a.targetSection.trim()
          : 'Общее замечание',
      comment: typeof a.comment === 'string' ? a.comment.trim() : '',
      status: allowedStatuses.has(a.status as PeerReviewAnnotation['status'])
        ? (a.status as PeerReviewAnnotation['status'])
        : 'open',
      createdAt:
        typeof a.createdAt === 'string' && a.createdAt.trim()
          ? a.createdAt.trim()
          : new Date().toISOString(),
    }))
    .filter((a) => a.comment.length > 0);

  return {
    annotations,
    lessonId: typeof obj.lessonId === 'string' ? obj.lessonId : undefined,
  };
}
