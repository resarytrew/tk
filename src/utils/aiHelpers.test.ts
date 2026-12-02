import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoLessonDraft } from '../data/catalogs';
import {
  accumulateAiUsage,
  buildUsageRecord,
  createEmptyAiUsage,
  estimateTokenCostUsd,
  formatEstimatedRub,
} from './aiUsage';
import { AUDIT_14_DIRECTIONS } from '../data/auraExpertModes';
import {
  validateAiAuditResponse,
  validateContentPlanResponse,
  validateGoalsResponse,
  validateMaterialsResponse,
  validateStageReviewResponse,
  validateSubjectContentResponse,
} from './aiValidation';
import {
  buildStepAwareAuraContext,
  MAX_AURA_CONTEXT_DIGEST_CHARS,
} from './auraContext';
import { safeSaveJsonToStorage } from './safeStorage';
import type { StepId } from '../types/lesson';

test('aiUsage tracks tokens, accumulates requests, and formats RUB cost cleanly', () => {
  const empty = createEmptyAiUsage();
  assert.equal(empty.requestCount, 0);
  assert.equal(formatEstimatedRub(0), '0,00 ₽');

  const r1 = buildUsageRecord({
    model: 'gemini-4-hydrogen',
    endpoint: '/api/ai/goals',
    promptTokens: 2000,
    outputTokens: 1000,
    thinkingTokens: 500,
  });
  assert.equal(r1.totalTokens, 3500);
  assert.ok(r1.estimatedCostUsd > 0);
  assert.equal(
    r1.estimatedCostUsd,
    estimateTokenCostUsd('gemini-4-hydrogen', 2000, 1000, 500)
  );

  const after1 = accumulateAiUsage(empty, r1);
  assert.equal(after1.requestCount, 1);
  assert.equal(after1.totalTokens, 3500);
  assert.equal(after1.lastRequest?.endpoint, '/api/ai/goals');

  const r2 = buildUsageRecord({
    model: 'gemini-4-hydrogen',
    endpoint: '/api/ai/content',
    promptTokens: 3000,
    outputTokens: 2000,
  });
  const after2 = accumulateAiUsage(after1, r2);
  assert.equal(after2.requestCount, 2);
  assert.equal(after2.promptTokens, 5000);
  assert.equal(after2.outputTokens, 3000);
  assert.equal(after2.totalTokens, 8500);
  assert.ok(formatEstimatedRub(after2.estimatedCostUsd).endsWith('₽'));
});

test('aiValidation normalizes valid AI payloads and rejects malformed responses', () => {
  assert.throws(() => validateGoalsResponse(null));
  assert.throws(() => validateGoalsResponse({ goals: { mainGoal: '', subjectResults: [] } }));

  const validGoals = validateGoalsResponse({
    concept: { lessonMetaphor: 'Метафора', problemQuestion: 'Вопрос?' },
    goals: {
      mainGoal: 'Сформировать умение анализировать реформы',
      subjectResults: ['Называть причины и итоги реформ'],
      cognitiveUud: ['Сравнивать источники'],
    },
  });
  assert.equal(validGoals.goals.mainGoal, 'Сформировать умение анализировать реформы');
  assert.equal(validGoals.goals.subjectResults.length, 1);

  assert.throws(() => validateSubjectContentResponse({ keyConcepts: [], lessonPlanOutline: [] }));
  assert.throws(() =>
    validateSubjectContentResponse({ keyConcepts: ['Модернизация'], lessonPlanOutline: [] })
  );
  assert.throws(() =>
    validateSubjectContentResponse({ keyConcepts: [], lessonPlanOutline: ['1. Причины'] })
  );
  const validCore = validateSubjectContentResponse({
    keyConcepts: ['Модернизация', 'Сенат'],
    lessonPlanOutline: ['1. Причины', '2. Итоги'],
  });
  assert.equal(validCore.keyConcepts.length, 2);

  const unwrappedCore = validateSubjectContentResponse({
    subjectContent: {
      key_concepts: 'Абсолютизм\nКоллегии\nСенат',
      lesson_plan_outline: '1. Предпосылки\n2. Реформы',
    },
  });
  assert.equal(unwrappedCore.keyConcepts.length, 3);
  assert.equal(unwrappedCore.lessonPlanOutline.length, 2);

  assert.throws(() => validateContentPlanResponse({ stages: [] }, 45));
  assert.throws(() => validateContentPlanResponse({ stages: [null] }, 45));
  assert.throws(() =>
    validateGoalsResponse({
      goals: { mainGoal: 'Цель', subjectResults: [{ bad: 1 }] },
    })
  );
  assert.throws(() =>
    validateSubjectContentResponse({
      keyConcepts: [{ term: 'not-a-string' }],
      lessonPlanOutline: ['1. Пункт'],
    })
  );
  assert.throws(() => validateMaterialsResponse({}));

  // 6 stages x 180 min targeting 45 min must normalize cleanly to exact sum 45, all >= 1
  const scaledPlan = validateContentPlanResponse(
    {
      methods: [{ name: 'Фишбоун', description: 'Разбор причин' }],
      stages: Array.from({ length: 6 }, (_, i) => ({
        title: `Этап ${i + 1}`,
        stageGoal: `Цель ${i + 1}`,
        durationMinutes: 180,
        teacherActivity: 'Ставит задачу',
        studentActivity: 'Решают задачу',
      })),
    },
    45
  );
  assert.equal(scaledPlan.stages.length, 6);
  assert.equal(
    scaledPlan.stages.reduce((acc, s) => acc + s.durationMinutes, 0),
    45
  );
  assert.ok(scaledPlan.stages.every((s) => s.durationMinutes >= 1));

  // Negative duration sanitized to exact target
  const validPlan = validateContentPlanResponse(
    {
      methods: [{ name: 'Фишбоун', description: 'Разбор причин' }],
      stages: [
        {
          title: 'Этап 1',
          stageGoal: 'Мотивировать учащихся',
          durationMinutes: -5,
          teacherActivity: 'Ставит задачу',
          studentActivity: 'Отвечают',
        },
      ],
    },
    45
  );
  assert.equal(validPlan.stages.length, 1);
  assert.equal(validPlan.stages[0].durationMinutes, 45);
  assert.equal(validPlan.stages[0].stageGoal, 'Мотивировать учащихся');

  // Materials validator preserves sourceMaterial and studentResponseFormat
  const validMats = validateMaterialsResponse({
    worksheetTasks: [
      {
        level: 'Базовый',
        title: 'Работа с источником',
        instruction: 'Прочитайте указ и выделите 2 цели реформы.',
        sourceMaterial: 'Из указа 1711 года об учреждении Правительствующего Сената...',
        studentResponseFormat: 'Таблица из 2 колонок: «Причина» / «Итог»',
        answerHint: 'Управление в отсутствие царя, контроль финансов.',
      },
    ],
  });
  assert.equal(validMats.worksheetTasks.length, 1);
  assert.ok(validMats.worksheetTasks[0].sourceMaterial?.includes('1711'));
  assert.ok(validMats.worksheetTasks[0].studentResponseFormat?.includes('Таблица'));

  // Audit validator must reject empty AND partial/fake arrays (e.g., 1 fake dimension instead of 14)
  assert.throws(() => validateAiAuditResponse({ dimensions: [] }, 'hash-1'));
  assert.throws(() =>
    validateAiAuditResponse(
      {
        overallVerdict: 'strong',
        executiveSummary: 'Фейковый аудит из 1 критерия',
        dimensions: [
          {
            id: 'alignment',
            title: 'Неканонический критерий',
            verdict: 'strong',
            analysis: 'Ок',
            concreteFix: '',
            targetStep: 5,
          },
        ],
      },
      'hash-fake'
    )
  );

  // Verdict consistency: overallVerdict 'strong' must be downgraded when a dimension is 'critical' or 'insufficient_data'
  const fullDimsCritical = AUDIT_14_DIRECTIONS.map((d) => ({
    id: d.id,
    title: d.title,
    verdict: d.number === 4 ? 'critical' : d.number === 2 ? 'insufficient_data' : 'strong',
    analysis: 'Подробный разбор критерия.',
    concreteFix: 'Уточнить по параграфу.',
    targetStep: d.defaultTargetStep,
  }));
  const validAudit = validateAiAuditResponse(
    {
      overallVerdict: 'strong',
      executiveSummary: 'Хорошая структура, но есть критическое замечание по содержанию.',
      strengths: ['Чёткая проблема'],
      criticalRisks: ['Нет опоры на параграф'],
      dimensions: fullDimsCritical,
    },
    'hash-abc'
  );
  assert.equal(validAudit.sourceHash, 'hash-abc');
  assert.equal(validAudit.dimensions.length, 14);
  assert.equal(validAudit.overallVerdict, 'critical');
  assert.equal(
    validAudit.dimensions.find((d) => d.id === 'fgos_frp_alignment')?.verdict,
    'insufficient_data'
  );

  // Stage review validation: contradiction finding forces verdict 'contradictions' & filters disallowed fieldKey
  const stageRev = validateStageReviewResponse(
    {
      verdict: 'approved',
      summary: 'Найдено расхождение цели и возраста.',
      findings: [
        {
          id: 'f1',
          criterion: 'Соответствие возрасту',
          status: 'contradiction',
          comment: 'Слишком сложный объём для 6 класса.',
          suggestion: 'Сократить до 2 ключевых понятий.',
        },
      ],
      recommendedProposal: {
        label: 'Обновить главную цель',
        fieldKey: 'goals.mainGoal',
        value: 'К концу урока ученики смогут объяснить 2 причины реформ.',
      },
    },
    'goals',
    'hash-goals-1'
  );
  assert.equal(stageRev.verdict, 'contradictions');
  assert.equal(stageRev.recommendedProposal?.fieldKey, 'goals.mainGoal');
  assert.equal(stageRev.teacherDecision, 'pending');
});

test('safeSaveJsonToStorage handles QuotaExceededError gracefully and recovers by trimming inline base64 images', () => {
  const demo = createDemoLessonDraft();
  demo.presentation.slides[0].image = {
    src: 'data:image/png;base64,' + 'A'.repeat(2000),
    alt: 'Тест',
    position: 'right',
    fit: 'cover',
  };

  // Case 1: always throws QuotaExceededError -> returns ok:false, quotaExceeded:true, warning without throwing
  const alwaysFullStorage = {
    setItem: () => {
      const err = new Error('QuotaExceededError');
      err.name = 'QuotaExceededError';
      throw err;
    },
  };
  const failed = safeSaveJsonToStorage('test_key', demo, alwaysFullStorage);
  assert.equal(failed.ok, false);
  assert.equal(failed.quotaExceeded, true);
  assert.ok(failed.warning && failed.warning.length > 10);

  // Case 2: fails only when inline data:image is present, succeeds once trimmed
  let savedPayload = '';
  const recoveringStorage = {
    setItem: (_k: string, v: string) => {
      if (v.includes('data:image/png;base64,')) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      savedPayload = v;
    },
  };
  const recovered = safeSaveJsonToStorage('test_key', demo, recoveringStorage);
  assert.equal(recovered.ok, true);
  assert.equal(recovered.recoveredByTrimmingImages, true);
  assert.ok(recovered.warning && recovered.warning.length > 10);
  assert.equal(savedPayload.includes('data:image/png;base64,'), false);
});

test('buildStepAwareAuraContext includes normative sources, full UUDs on Step 5, and zero truncation across steps 1–6', () => {
  const demo = createDemoLessonDraft();
  demo.parameters.textbookParagraph = '§ 5. Реформы Петра I (Мединский, с. 34–40)';
  demo.parameters.workProgramRequirements = 'Умение характеризовать причины Северной войны';
  demo.parameters.valueOrientations = 'Патриотизм, созидательный труд';

  // Every step 1..6 must fit completely inside the shared server budget with zero truncation
  for (const step of [1, 2, 3, 4, 5, 6] as StepId[]) {
    const ctx = buildStepAwareAuraContext(demo, step);
    assert.ok(
      ctx.stepDigest.length > 0 && ctx.stepDigest.length < MAX_AURA_CONTEXT_DIGEST_CHARS,
      `Step ${step} digest (${ctx.stepDigest.length} chars) must stay strictly below server budget (${MAX_AURA_CONTEXT_DIGEST_CHARS})`
    );
    assert.ok(ctx.stepDigest.includes('Реформы Петра I'));
    assert.ok(ctx.stepDigest.includes('Северной войны'));
    assert.ok(ctx.stepDigest.includes('Патриотизм'));
  }

  // Step 5 (Didactics expert) MUST receive ALL goals, UUDs, personal results, UbD concept, subject core, stages & full rubric descriptors
  const ctx5 = buildStepAwareAuraContext(demo, 5, [], 'didactics_expert');
  assert.ok(ctx5.stepDigest.includes('[Цели и планируемые результаты ФГОС]'));
  assert.ok(ctx5.stepDigest.includes(demo.goals.mainGoal));
  for (const uud of [
    ...demo.goals.cognitiveUud,
    ...demo.goals.regulatoryUud,
    ...demo.goals.communicativeUud,
    ...demo.goals.personalResults,
    ...demo.goals.subjectResults,
  ]) {
    assert.ok(ctx5.stepDigest.includes(uud), `Step 5 context missing planned result/UUD: ${uud}`);
  }
  assert.ok(ctx5.stepDigest.includes(demo.concept.bigIdea));
  assert.ok(ctx5.stepDigest.includes(demo.subjectContent.keyConcepts[0]));
  assert.ok(ctx5.stepDigest.includes(demo.stages[0].title));
  assert.ok(ctx5.stepDigest.includes(demo.materials.criteria[0].levelLow));
  assert.ok(ctx5.stepDigest.includes(demo.materials.reflection.prompts[0]));

  const ctx4 = buildStepAwareAuraContext(demo, 4, [], 'tech_expert');
  assert.ok(ctx4.stepDigest.includes('[Предметное ядро урока]'));
  assert.ok(ctx4.stepDigest.includes('[Текущий поэтапный план урока'));
  assert.ok(ctx4.stepDigest.includes(demo.stages[demo.stages.length - 1].studentActivity));

  const ctx6 = buildStepAwareAuraContext(demo, 6, [], 'organization_expert');
  assert.ok(ctx6.stepDigest.includes('[Результаты технической проверки карты'));
  assert.ok(ctx6.stepDigest.includes(demo.materials.homeworkCreative));
});

