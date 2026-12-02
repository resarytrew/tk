import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDefaultMethodsForTechnologies,
  calculateGradeScale,
  calculateMaxRubricPoints,
  calculateTotalDuration,
  computeGoalsHash,
  computeLessonAuditHash,
  computeStagesHash,
  computeTargetHash,
  filterSubjects,
  findInvalidStageDurations,
  getCompletionPercentage,
  getDurationStatus,
  getStaleMaterialFlags,
  inferFgosLevelFromGrade,
  isExpertReviewStale,
  mergeTeacherAndAiMethods,
  normalizeLessonDraft,
  sanitizeFilename,
  validateStep,
} from './lessonLogic';
import { createDemoLessonDraft, createEmptyDraft, SUBJECTS } from '../data/catalogs';
import type { LessonDraft, LessonMethod } from '../types/lesson';

test('inferFgosLevelFromGrade maps Russian school grades accurately', () => {
  assert.equal(inferFgosLevelFromGrade('1'), 'НОО (1-4)');
  assert.equal(inferFgosLevelFromGrade('4Б'), 'НОО (1-4)');
  assert.equal(inferFgosLevelFromGrade('5'), 'ООО (5-9)');
  assert.equal(inferFgosLevelFromGrade('9'), 'ООО (5-9)');
  assert.equal(inferFgosLevelFromGrade('10'), 'СОО (10-11)');
  assert.equal(inferFgosLevelFromGrade('11А'), 'СОО (10-11)');
  assert.equal(inferFgosLevelFromGrade(''), 'ООО (5-9)');
});

test('filterSubjects matches Russian names and categories case-insensitively', () => {
  const hist = filterSubjects('истор', SUBJECTS);
  assert.equal(hist.length, 1);
  assert.equal(hist[0].name, 'История');

  const exact = filterSubjects('точные', SUBJECTS);
  assert.ok(exact.some((s) => s.name === 'Математика'));
  assert.ok(exact.some((s) => s.name === 'Информатика'));
});

test('validateStep allows Step 1 with primaryTechnologyId even when supporting technologies is empty', () => {
  const empty = createEmptyDraft();
  const s1 = validateStep(1, empty);
  assert.equal(s1.isValid, false);
  assert.ok(s1.errors.length >= 1);

  empty.subject = 'Физика';
  empty.technologies = [];
  empty.primaryTechnologyId = 'problem_based_learning_melnikova';
  assert.equal(validateStep(1, empty).isValid, true);

  const s2 = validateStep(2, empty);
  assert.equal(s2.isValid, false);
  assert.equal(s2.errors.length, 2);

  empty.parameters.grade = '8';
  empty.parameters.topic = 'Закон Ома для участка цепи';
  assert.equal(validateStep(2, empty).isValid, true);
});

test('validateStep(4) and getDurationStatus reject negative, zero, and NaN stage durations', () => {
  const demo = createDemoLessonDraft();
  demo.stages[0].durationMinutes = -10;
  assert.equal(findInvalidStageDurations(demo.stages).length, 1);

  const status = getDurationStatus(demo.stages, 45);
  assert.equal(status.status, 'invalid');
  assert.equal(status.hasInvalidDuration, true);

  const step4 = validateStep(4, demo);
  assert.equal(step4.isValid, false);
  assert.ok(step4.errors.some((e) => e.toLowerCase().includes('длительност')));

  demo.stages[0].durationMinutes = 0;
  assert.equal(getDurationStatus(demo.stages, 45).status, 'invalid');

  demo.stages[0].durationMinutes = Number.NaN;
  assert.equal(getDurationStatus(demo.stages, 45).status, 'invalid');
});

test('validateStep and normalizeLessonDraft safely handle partial/legacy drafts without throwing', () => {
  const partialLegacy = {
    subject: 'История',
    agent: { style: 'constructivist' },
    parameters: { grade: '8', topic: 'Пётр I' },
  } as unknown as LessonDraft;

  for (const step of [1, 2, 3, 4, 5, 6] as const) {
    const res = validateStep(step, partialLegacy);
    assert.equal(typeof res.isValid, 'boolean');
    assert.ok(Array.isArray(res.errors));
  }

  const normalized = normalizeLessonDraft(partialLegacy);
  assert.ok(typeof normalized.primaryTechnologyId === 'string' && normalized.primaryTechnologyId.length > 0);
  assert.ok(Array.isArray(normalized.technologies));
  assert.equal(typeof normalized.parameters.textbookParagraph, 'string');
  assert.equal(typeof normalized.parameters.workProgramRequirements, 'string');
  assert.equal(typeof normalized.parameters.valueOrientations, 'string');
  assert.equal(typeof normalized.concept.problemQuestion, 'string');
  assert.ok(Array.isArray(normalized.subjectContent.keyConcepts));
  assert.ok(Array.isArray(normalized.selectedFindingIds));
  assert.ok(Array.isArray(normalized.goals.subjectResults));
  assert.ok(Array.isArray(normalized.stages));
  assert.ok(Array.isArray(normalized.materials.worksheetTasks));
  assert.ok(Array.isArray(normalized.materials.criteria));
  assert.ok(Array.isArray(normalized.materials.advancedMaterials));
  assert.ok(Array.isArray(normalized.presentation.slides));
  assert.equal(normalized.aiUsage?.requestCount, 0);
  assert.equal(validateStep(1, normalized).isValid, true);
  assert.equal(validateStep(2, normalized).isValid, true);
});

test('duration math detects exact, under, and over timing', () => {
  const demo = createDemoLessonDraft();
  assert.equal(calculateTotalDuration(demo.stages), 45);
  assert.equal(getDurationStatus(demo.stages, 45).status, 'exact');
  assert.equal(getDurationStatus(demo.stages, 40).status, 'over');
  assert.equal(getDurationStatus(demo.stages, 40).diff, 5);
  assert.equal(getDurationStatus(demo.stages, 50).status, 'under');
  assert.equal(getDurationStatus(demo.stages, 50).diff, -5);
});

test('buildDefaultMethodsForTechnologies maps multiple technologies cleanly', () => {
  const methods = buildDefaultMethodsForTechnologies(['problem_learning', 'case_study']);
  assert.ok(methods.length >= 3);
  assert.ok(methods.every((m) => m.selected));
  assert.ok(methods.some((m) => m.technologyId === 'problem_learning'));
  assert.ok(methods.some((m) => m.technologyId === 'case_study'));
});

test('mergeTeacherAndAiMethods preserves teacher-selected and custom methods without duplicates', () => {
  const existing: LessonMethod[] = [
    {
      id: 'custom-1',
      name: 'Мой авторский блиц',
      technologyId: 'custom',
      technologyName: 'Авторский приём учителя',
      stageHint: 'Актуализация',
      description: 'Быстрый разбор 3 фактов',
      selected: true,
    },
    {
      id: 'm-2',
      name: 'Фишбоун',
      technologyId: 'critical_thinking',
      technologyName: 'РКМЧП',
      stageHint: 'Осмысление',
      description: 'Схема',
      selected: true,
    },
    {
      id: 'm-3',
      name: 'Невыбранный дефолт',
      technologyId: 'critical_thinking',
      technologyName: 'РКМЧП',
      stageHint: 'Старт',
      description: 'Снятый учителем',
      selected: false,
    },
  ];
  const aiMethods: LessonMethod[] = [
    {
      id: 'ai-1',
      name: 'Мой авторский блиц',
      technologyId: 'general',
      technologyName: 'AI',
      stageHint: 'Этап 1',
      description: 'Дубликат от AI',
      selected: true,
    },
    {
      id: 'ai-2',
      name: 'Кластер',
      technologyId: 'critical_thinking',
      technologyName: 'РКМЧП',
      stageHint: 'Рефлексия',
      description: 'Новый приём AI',
      selected: true,
    },
    {
      id: 'ai-3',
      name: 'Невыбранный дефолт',
      technologyId: 'critical_thinking',
      technologyName: 'РКМЧП',
      stageHint: 'Старт',
      description: 'Попытка ИИ вернуть отклонённый учителем приём',
      selected: true,
    },
  ];

  const merged = mergeTeacherAndAiMethods(existing, aiMethods);
  assert.equal(merged.length, 4);
  assert.equal(merged[0].id, 'custom-1');
  assert.equal(merged[0].selected, true);
  assert.equal(merged[1].id, 'm-2');
  const rejected = merged.find((m) => m.id === 'm-3');
  assert.ok(rejected, 'Deselected teacher method must remain tracked');
  assert.equal(rejected.selected, false, 'AI must NOT re-enable a deselected teacher method');
  assert.equal(merged.filter((m) => m.name === 'Невыбранный дефолт').length, 1);
  assert.ok(merged.some((m) => m.name === 'Кластер' && m.selected));
});

test('calculateGradeScale produces strictly non-overlapping valid contiguous partitions for maxPoints 0..100', () => {
  assert.deepEqual(calculateGradeScale(0), []);

  for (let maxPts = 1; maxPts <= 100; maxPts++) {
    const bands = calculateGradeScale(maxPts);
    assert.ok(bands.length >= 1 && bands.length <= 4, `Unexpected band count for ${maxPts}`);

    // Top band ends at maxPts and bottom band starts at 0
    assert.equal(bands[0].maxPoints, maxPts, `Top maxPoints mismatch for ${maxPts}`);
    assert.equal(bands[bands.length - 1].minPoints, 0, `Bottom minPoints mismatch for ${maxPts}`);

    for (let i = 0; i < bands.length; i++) {
      assert.ok(
        bands[i].minPoints <= bands[i].maxPoints,
        `Inverted range at maxPts=${maxPts}: ${bands[i].minPoints}..${bands[i].maxPoints}`
      );
      if (i > 0) {
        assert.equal(
          bands[i].maxPoints,
          bands[i - 1].minPoints - 1,
          `Overlap or gap at maxPts=${maxPts} between ${bands[i - 1].minPoints} and ${bands[i].maxPoints}`
        );
      }
    }
  }

  const demo = createDemoLessonDraft();
  assert.equal(calculateMaxRubricPoints(demo.materials.criteria), 9);
});

test('getStaleMaterialFlags detects stale stages, materials, presentation, and AI audit after edits', () => {
  const demo = createDemoLessonDraft();
  const goalsHash = computeGoalsHash(demo);
  const stagesHash = computeStagesHash(demo);
  const auditHash = computeLessonAuditHash(demo);

  demo.syncMeta = {
    stagesSourceHash: goalsHash,
    materialsSourceHash: stagesHash,
    presentationSourceHash: stagesHash,
  };
  demo.aiAudit = {
    generatedAt: new Date().toISOString(),
    sourceHash: auditHash,
    overallVerdict: 'strong',
    executiveSummary: 'Ок',
    strengths: [],
    criticalRisks: [],
    dimensions: [],
  };

  let flags = getStaleMaterialFlags(demo);
  assert.equal(flags.stagesStale, false);
  assert.equal(flags.materialsStale, false);
  assert.equal(flags.presentationStale, false);
  assert.equal(flags.aiAuditStale, false);

  // Edit mainGoal -> stages & AI audit become stale
  demo.goals.mainGoal = 'Новая цель урока после редактирования';
  flags = getStaleMaterialFlags(demo);
  assert.equal(flags.stagesStale, true);
  assert.equal(flags.aiAuditStale, true);

  // Edit stage title -> materials & presentation become stale
  demo.stages[0].title = 'Изменённый этап';
  flags = getStaleMaterialFlags(demo);
  assert.equal(flags.materialsStale, true);
  assert.equal(flags.presentationStale, true);

  // Edit subjectContent.keyDates -> marks aiAuditStale AND subjectContent stage review stale
  const freshDemo = createDemoLessonDraft();
  freshDemo.aiAudit = {
    generatedAt: new Date().toISOString(),
    sourceHash: computeLessonAuditHash(freshDemo),
    overallVerdict: 'strong',
    executiveSummary: 'Ок',
    strengths: [],
    criticalRisks: [],
    dimensions: [],
  };
  freshDemo.expertReviews = {
    subjectContent: {
      target: 'subjectContent',
      expertMode: 'subject_expert',
      sourceHash: computeTargetHash(freshDemo, 'subjectContent'),
      verdict: 'approved',
      summary: 'Ядро проверено',
      findings: [],
      teacherDecision: 'accepted',
      reviewedAt: new Date().toISOString(),
    },
  };
  assert.equal(getStaleMaterialFlags(freshDemo).aiAuditStale, false);
  assert.equal(isExpertReviewStale(freshDemo, 'subjectContent'), false);

  freshDemo.subjectContent.keyDates = [...freshDemo.subjectContent.keyDates, '1721 — Ништадтский мир'];
  assert.equal(getStaleMaterialFlags(freshDemo).aiAuditStale, true);
  assert.equal(isExpertReviewStale(freshDemo, 'subjectContent'), true);
});

test('sanitizeFilename produces safe .docx filename and completion reaches 100% on demo', () => {
  const name = sanitizeFilename('История', '8', 'Пётр I: реформы / итоги?');
  assert.ok(name.endsWith('.docx'));
  assert.equal(name.includes(':'), false);
  assert.equal(name.includes('/'), false);
  assert.equal(name.includes('?'), false);

  assert.equal(getCompletionPercentage(createDemoLessonDraft()), 100);
});
