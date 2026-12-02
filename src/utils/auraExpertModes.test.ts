import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AURA_EXPERT_MODES,
  AUDIT_14_DIRECTIONS,
  EXPERT_REVIEW_TARGETS,
  getDefaultExpertModeForStep,
  getExpertModeById,
  getTechnologyMechanismGuide,
  inferExpertModeForAuditDimension,
} from '../data/auraExpertModes';
import { createDemoLessonDraft } from '../data/catalogs';
import { PRIMARY_TECHNOLOGY_MODELS } from '../data/pedagogicalModels';
import { validateAiAuditResponse } from './aiValidation';
import { formatLessonMapAsMarkdown } from './lessonTextExport';
import { buildLessonDocxDocument } from './wordExport';
import type { StepId } from '../types/lesson';

test('all 5 Aura expert modes have distinct codes, operational rubrics, and quick prompts', () => {
  assert.equal(AURA_EXPERT_MODES.length, 5);
  const codes = new Set(AURA_EXPERT_MODES.map((m) => m.code));
  assert.deepEqual([...codes], ['01', '02', '03', '04', '05']);

  for (const mode of AURA_EXPERT_MODES) {
    assert.ok(mode.title.length >= 10, `Mode ${mode.id} missing title`);
    assert.ok(mode.focusSummary.length >= 20, `Mode ${mode.id} missing focusSummary`);
    assert.ok(mode.systemRubric.length >= 150, `Mode ${mode.id} missing concrete rubric`);
    assert.ok(mode.quickPrompts.length >= 2, `Mode ${mode.id} needs quickPrompts`);
    assert.equal(getExpertModeById(mode.id).id, mode.id);
  }

  for (const step of [1, 2, 3, 4, 5, 6] as StepId[]) {
    const defaultId = getDefaultExpertModeForStep(step);
    assert.ok(AURA_EXPERT_MODES.some((m) => m.id === defaultId));
  }
});

test('all 11 primary technologies have distinct non-empty operational mechanism guides', () => {
  const seen = new Set<string>();
  for (const tech of PRIMARY_TECHNOLOGY_MODELS) {
    const guide = getTechnologyMechanismGuide(tech.id);
    assert.ok(guide.length >= 80, `Missing mechanism guide for ${tech.id}`);
    assert.ok(!seen.has(guide), `Duplicate mechanism guide for ${tech.id}`);
    seen.add(guide);
  }
});

test('all 14 audit directions cover all 5 expert modes and validate cleanly', () => {
  assert.equal(AUDIT_14_DIRECTIONS.length, 14);
  const ids = new Set(AUDIT_14_DIRECTIONS.map((d) => d.id));
  assert.equal(ids.size, 14);

  const coveredModes = new Set(AUDIT_14_DIRECTIONS.map((d) => d.expertMode));
  assert.equal(coveredModes.size, 5);

  const mockRaw = {
    overallVerdict: 'needs_work',
    executiveSummary: 'Карта структурно собрана, но требует уточнения хронометража.',
    strengths: ['Чёткая логика проблемного диалога'],
    criticalRisks: ['Перегружен этап первичного закрепления'],
    dimensions: AUDIT_14_DIRECTIONS.map((d) => ({
      id: d.id,
      title: d.title,
      // Omit expertMode on half to verify fallback inference
      expertMode: d.number % 2 === 0 ? d.expertMode : undefined,
      verdict: d.number === 13 ? 'critical' : 'strong',
      analysis: `Разбор по критерию ${d.title}`,
      concreteFix: `Конкретная правка по критерию ${d.title}`,
      targetStep: d.defaultTargetStep,
    })),
  };

  const validated = validateAiAuditResponse(mockRaw, 'hash-test');
  assert.equal(validated.dimensions.length, 14);
  assert.equal(validated.overallVerdict, 'critical');
  for (const dir of AUDIT_14_DIRECTIONS) {
    const found = validated.dimensions.find((x) => x.id === dir.id);
    assert.ok(found, `Missing validated dimension ${dir.id}`);
    assert.equal(found.expertMode, dir.expertMode);
  }
  assert.equal(inferExpertModeForAuditDimension('goals_uud_quality'), 'goal_setting');
  assert.equal(inferExpertModeForAuditDimension('methodology_fit'), 'tech_expert');

  // Verify Mode 03 explicitly does NOT restrict number of additional technologies
  const techMode = getExpertModeById('tech_expert');
  assert.ok(techMode.systemRubric.includes('Не ограничивай количество дополнительных педагогических технологий'));

  // Verify all 7 stage review targets exist
  assert.equal(Object.keys(EXPERT_REVIEW_TARGETS).length, 7);
});

test('formatLessonMapAsMarkdown and Word export maintain full data parity', () => {
  const demo = createDemoLessonDraft();
  demo.materials.worksheetTasks[0].sourceMaterial = 'Выдержка из указа 1714 года о единонаследии.';
  demo.materials.worksheetTasks[0].studentResponseFormat = 'Сравнительная таблица из 2 столбцов';

  const md = formatLessonMapAsMarkdown(demo);

  assert.ok(md.includes(demo.parameters.topic));
  assert.ok(md.includes('## 1. Паспорт урока'));
  assert.ok(md.includes('## 2. Целевое ядро, концепция (UbD) и планируемые результаты'));
  assert.ok(md.includes('## 3. Предметное ядро урока'));
  assert.ok(md.includes('## 4. Ход урока (этапы технологической карты)'));
  assert.ok(md.includes('## 5. Дидактические материалы, оценивание и рефлексия'));
  assert.ok(md.includes(demo.goals.mainGoal));
  assert.ok(md.includes(demo.goals.educationalTask));
  assert.ok(md.includes(demo.goals.developmentalTask));
  assert.ok(md.includes(demo.goals.upbringingTask));
  assert.ok(md.includes('Выдержка из указа 1714 года'));
  assert.ok(md.includes('Сравнительная таблица из 2 столбцов'));
  assert.ok(md.includes(demo.stages[0].title));
  assert.ok(md.includes(demo.materials.reflection.techniqueName));

  // Build Word .docx document and verify it includes tasks and enriched worksheet fields
  const doc = buildLessonDocxDocument(demo);
  const serialized = JSON.stringify(doc);
  assert.ok(serialized.includes('Образовательная задача'));
  assert.ok(serialized.includes('Развивающая задача'));
  assert.ok(serialized.includes('Воспитательная задача'));
  assert.ok(serialized.includes('Выдержка из указа 1714 года'));
  assert.ok(serialized.includes('Сравнительная таблица из 2 столбцов'));
});
