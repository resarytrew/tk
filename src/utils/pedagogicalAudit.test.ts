import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoLessonDraft, createEmptyDraft } from '../data/catalogs';
import {
  DEFAULT_PEDAGOGICAL_FINDINGS,
  PRIMARY_TECHNOLOGY_MODELS,
} from '../data/pedagogicalModels';
import {
  calculateTotalDuration,
  computeGoalsHash,
  computeStagesHash,
} from './lessonLogic';
import {
  buildCanonicalStagesForTechnology,
  evaluateStructureCompliance,
  listAllPrimaryTechnologyIds,
  runTechnicalAudit,
} from './pedagogicalAudit';

test('all 11 canonical primary technologies (including TRIZ) produce exact target durations', () => {
  const techIds = listAllPrimaryTechnologyIds();
  assert.equal(techIds.length, 11);
  assert.ok(techIds.includes('triz_lesson'));
  assert.ok(techIds.includes('problem_based_learning_melnikova'));
  assert.ok(techIds.includes('research_activity'));

  for (const techId of techIds) {
    for (const target of [40, 45, 60, 90]) {
      const stages = buildCanonicalStagesForTechnology(techId, target);
      assert.ok(stages.length >= 5, `Expected >=5 stages for ${techId}`);
      assert.equal(
        calculateTotalDuration(stages),
        target,
        `Exact sum failed for ${techId} at ${target} min`
      );
      assert.ok(
        stages.every(
          (s) =>
            s.durationMinutes >= 1 &&
            s.title.trim().length > 0 &&
            (s.stageGoal ?? '').trim().length > 0
        ),
        `Invalid stage duration, title, or stageGoal for ${techId}`
      );
    }
  }
});

test('evaluateStructureCompliance reaches 100% for canonical order, penalizes reversed order, and rejects unrelated titles', () => {
  for (const model of PRIMARY_TECHNOLOGY_MODELS) {
    const stages = buildCanonicalStagesForTechnology(model.id, 45);
    const result = evaluateStructureCompliance(model.id, stages);
    assert.equal(result.compliancePercent, 100);
    assert.equal(result.inOrder, true);
    assert.equal(result.orderViolations, 0);
    assert.equal(result.missingStageTitles.length, 0);
  }

  // Reversed canonical stages must fail monotonic order check
  const canonicalMelnikova = buildCanonicalStagesForTechnology(
    'problem_based_learning_melnikova',
    45
  );
  const reversed = [...canonicalMelnikova].reverse();
  const reversedResult = evaluateStructureCompliance(
    'problem_based_learning_melnikova',
    reversed
  );
  assert.equal(reversedResult.inOrder, false);
  assert.ok(reversedResult.orderViolations > 0);
  assert.ok(reversedResult.compliancePercent < 100);

  // Random unrelated titles & descriptions must NOT get blind positional credit (0% compliance)
  const nonsense = canonicalMelnikova.map((s, idx) => ({
    ...s,
    title: `Случайный заголовок номер ${idx + 1} про яблоки`,
    stageGoal: 'Посчитать яблоки и груши в корзине.',
    methodUsed: 'Свободная беседа',
    expectedOutcome: 'Яблоки разложены по корзинам.',
  }));
  const nonsenseResult = evaluateStructureCompliance(
    'problem_based_learning_melnikova',
    nonsense
  );
  assert.equal(nonsenseResult.matchedCount, 0);
  assert.equal(nonsenseResult.compliancePercent, 0);

  const emptyResult = evaluateStructureCompliance('triz_lesson', []);
  assert.equal(emptyResult.compliancePercent, 0);
  assert.equal(emptyResult.missingStageTitles.length, 6);
});

test('runTechnicalAudit performs honest 6-check technical verification without fake 0-100 score', () => {
  const demo = createDemoLessonDraft();
  const demoReport = runTechnicalAudit(demo);

  assert.equal(demoReport.totalCount, 6);
  assert.equal(demoReport.failCount, 0);
  assert.equal(demoReport.status, 'ready');
  assert.equal('overallScore' in demoReport, false);

  // Break timing with a negative duration
  const negDurationDraft = createDemoLessonDraft();
  negDurationDraft.stages[1].durationMinutes = -5;
  const negReport = runTechnicalAudit(negDurationDraft);
  const timingCheck = negReport.checks.find((c) => c.category === 'timing');
  assert.equal(timingCheck?.status, 'fail');
  assert.equal(negReport.status, 'has_errors');

  // Stub/placeholder content must fail completeness
  const stubDraft = createDemoLessonDraft();
  stubDraft.goals.mainGoal = 'текст';
  stubDraft.stages[0].teacherActivity = 'пример';
  stubDraft.stages[0].studentActivity = 'asdf';
  const stubReport = runTechnicalAudit(stubDraft);
  const compCheck = stubReport.checks.find((c) => c.category === 'completeness');
  assert.equal(compCheck?.status, 'fail');

  // Empty draft should have errors
  const emptyReport = runTechnicalAudit(createEmptyDraft());
  assert.equal(emptyReport.status, 'has_errors');
  assert.ok(emptyReport.failCount >= 3);
});

test('runTechnicalAudit treats UbD dramatic metaphor as optional for skill/algorithmic models (Galperin, practical, modular, adaptive)', () => {
  for (const techId of [
    'galperin_method',
    'practical_lesson',
    'adaptive_lesson',
    'modular_lesson',
  ] as const) {
    const draft = createDemoLessonDraft();
    draft.primaryTechnologyId = techId;
    draft.stages = buildCanonicalStagesForTechnology(techId, 45).map((s, idx) => ({
      ...s,
      teacherActivity: `Учитель организует чёткий инструктаж и направляет работу класса на шаге ${idx + 1}.`,
      studentActivity: `Учащиеся выполняют учебное действие по алгоритму и фиксируют результат шага ${idx + 1}.`,
      expectedOutcome: `Сформировано конкретное умение этапа ${idx + 1}.`,
    }));
    draft.concept = {
      lessonMetaphor: '',
      mainConflict: '',
      problemQuestion: 'Как точно применить алгоритм решения задач нового типа?',
      bigIdea: 'Пошаговая отработка алгоритма формирует устойчивый практический навык.',
    };
    const report = runTechnicalAudit(draft);
    const compCheck = report.checks.find((c) => c.category === 'completeness');
    assert.equal(
      compCheck?.status,
      'pass',
      `Expected completeness pass without UbD metaphor for ${techId}, got ${compCheck?.status}: ${compCheck?.summary}`
    );
  }
});

test('runTechnicalAudit flags stale materials when goals/stages change after generation', () => {
  const draft = createDemoLessonDraft();
  draft.syncMeta = {
    stagesSourceHash: computeGoalsHash(draft),
    materialsSourceHash: computeStagesHash(draft),
    presentationSourceHash: computeStagesHash(draft),
  };
  const freshReport = runTechnicalAudit(draft);
  const freshCheck = freshReport.checks.find((c) => c.category === 'freshness');
  assert.equal(freshCheck?.status, 'pass');

  // Modify a stage after materials were generated
  draft.stages[0] = {
    ...draft.stages[0],
    title: 'Обновлённый этап после генерации материалов',
  };
  const staleReport = runTechnicalAudit(draft);
  const staleCheck = staleReport.checks.find((c) => c.category === 'freshness');
  assert.equal(staleCheck?.status, 'warn');
});

test('default personal findings library includes TRIZ and RKMP findings with application conditions', () => {
  assert.ok(DEFAULT_PEDAGOGICAL_FINDINGS.length >= 10);
  assert.ok(DEFAULT_PEDAGOGICAL_FINDINGS.some((f) => f.technologyTag === 'ТРИЗ'));
  assert.ok(
    DEFAULT_PEDAGOGICAL_FINDINGS.every(
      (f) =>
        f.name.trim().length > 0 &&
        f.description.trim().length > 10 &&
        f.applicationCondition.trim().length > 10
    )
  );
});
