import assert from 'node:assert/strict';
import test from 'node:test';
import { createDemoLessonDraft } from '../data/catalogs';
import { checkTechnologyCompatibility } from '../data/pedagogicalSkills';
import { evaluateQualityPassport } from '../domain/qualityPassport';
import {
  exportPeerReviewPackageJson,
  formatStudentWorksheetAsMarkdown,
  parsePeerReviewPackageJson,
} from './lessonTextExport';

test('formatStudentWorksheetAsMarkdown strictly strips all teacher answer keys and guides', () => {
  const demo = createDemoLessonDraft();
  demo.materials.worksheetTasks = [
    {
      id: 't-leak-1',
      level: 'Базовый',
      title: 'Анализ манифеста',
      sourceMaterial: 'Фрагмент подлинного документа о коллегиях.',
      instruction: 'Сформулируйте два отличия коллегий от приказов.',
      studentResponseFormat: 'Таблица из двух строк',
      answerHint: 'SECRET_ANSWER_HINT_9911',
      activityId: null,
      sourceId: null,
    },
  ];
  demo.materials.miniQuiz = [
    {
      id: 'q-leak-1',
      question: 'В каком году был подписан Ништадтский мир?',
      options: ['1709', '1721', '1725'],
      correctAnswer: 'SECRET_CORRECT_1721',
    },
  ];
  demo.materials.advancedMaterials = [
    {
      id: 'adv-fish-1',
      type: 'fishbone',
      title: 'Фишбоун: реформы',
      summary: 'Причинно-следственный разбор реформ.',
      sections: [],
      integrationMode: 'in_lesson',
      targetStageId: demo.stages[0]?.id ?? null,
      estimatedMinutes: 7,
      studentPromptOnly: 'Заполните верхние и нижние кости схемы.',
      teacherGuide: 'SECRET_TEACHER_GUIDE_7733',
      teacherAnswerKey: 'SECRET_TEACHER_KEY_8822',
      fishboneData: {
        problem: 'Почему реформы вызвали сопротивление?',
        causes: ['Налоги'],
        facts: ['Подушная подать'],
        openStudentPrompt: 'Сформулируйте собственный вывод на основе фактов.',
        teacherModelConclusion: 'SECRET_MODEL_CONCLUSION_6644',
      },
    },
  ];

  const md = formatStudentWorksheetAsMarkdown(demo);

  assert.ok(md.includes('Анализ манифеста'));
  assert.ok(md.includes('В каком году был подписан Ништадтский мир?'));
  assert.ok(!md.includes('SECRET_ANSWER_HINT_9911'));
  assert.ok(!md.includes('SECRET_TEACHER_KEY_8822'));
  assert.ok(!md.includes('SECRET_CORRECT_1721'));
  assert.ok(!md.includes('SECRET_TEACHER_GUIDE_7733'));
  assert.ok(!md.includes('SECRET_MODEL_CONCLUSION_6644'));
});

test('exportPeerReviewPackageJson and parsePeerReviewPackageJson round-trip annotations safely', () => {
  const demo = createDemoLessonDraft();
  demo.reviewAnnotations = [
    {
      id: 'ann-1',
      authorName: 'Методист МО',
      authorRole: 'Методист',
      section: 'Этап 3',
      comment: 'Уточнить хронометраж работы с источником.',
      status: 'open',
      createdAt: '2026-11-30T10:00:00.000Z',
    },
  ];

  const json = exportPeerReviewPackageJson(demo);
  const parsed = parsePeerReviewPackageJson(json);

  assert.equal(parsed.annotations.length, 1);
  assert.equal(parsed.annotations[0].authorName, 'Методист МО');
  assert.equal(parsed.annotations[0].section, 'Этап 3');

  assert.throws(() => parsePeerReviewPackageJson('not-json'));
});

test('checkTechnologyCompatibility detects incompatible combinations and 45-min overload', () => {
  const overloaded = checkTechnologyCompatibility('galperin_method', [
    'pbl',
    'flipped',
    'gamification',
    'triz',
  ]);
  assert.ok(Boolean(overloaded.overloadWarning));

  const clean = checkTechnologyCompatibility('problem_based_learning_makhmutov', [
    'critical_thinking',
  ]);
  assert.equal(clean.overloadWarning, undefined);
});

test('evaluateQualityPassport separates L1-L4, enforces non-compensatory blockers, and honors AuthorOverride', () => {
  const demo = createDemoLessonDraft();
  const broken = { ...demo, stages: [], learningActivities: [] };
  const brokenReport = evaluateQualityPassport(broken);
  assert.ok(brokenReport.criticalBlockersCount > 0);
  assert.equal(brokenReport.overallStatus, 'blocked_critical');

  const levels = new Set(brokenReport.levels.map((l) => l.level));
  assert.ok(levels.has('L1'));
  assert.ok(levels.has('L2'));
  assert.ok(levels.has('L3'));
  assert.ok(levels.has('L4'));

  const demoReport = evaluateQualityPassport(demo);
  const firstWarning = demoReport.allItems.find((c) => c.status === 'warn');
  if (firstWarning) {
    const withOverride = {
      ...demo,
      authorOverrides: [
        {
          id: 'ovr-test-1',
          checkId: firstWarning.id,
          rationale: 'Осознанный авторский приём для данного класса.',
          createdAt: '2026-11-30T10:00:00.000Z',
        },
      ],
    };
    const overriddenReport = evaluateQualityPassport(withOverride);
    const updatedCheck = overriddenReport.allItems.find((c) => c.id === firstWarning.id);
    assert.equal(updatedCheck?.status, 'overridden');
  }
});
