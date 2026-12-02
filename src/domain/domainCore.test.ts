import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoLessonDraft } from '../data/catalogs';
import type {
  AdaptiveBranch,
  LearningActivity,
  LessonDraft,
  LessonPatchProposal,
  SourceRecord,
  WorksheetTask,
} from '../types/lesson';
import {
  formatActiveCoDesignDecisionsForAura,
  getDecisionsForEntity,
  recordCoDesignDecision,
  supersedeCoDesignDecision,
} from './coDesignJournal';
import {
  computeActivityDependencyImpact,
  computeAlignmentMatrix,
  computeHonestTimingReport,
  validateGraphIntegrity,
} from './lessonGraph';
import {
  CURRENT_LESSON_SCHEMA_VERSION,
  migrateLessonDraft,
} from './lessonMigration';
import {
  bindAdvancedMaterialToStage,
  bindWorksheetTaskToActivity,
  deleteLearningActivity,
  deleteLearningOutcome,
  deleteSourceRecord,
  renameStage,
  upsertAdaptiveBranch,
  upsertLearningActivity,
  upsertLearningOutcome,
  upsertSourceRecord,
  upsertWorksheetTask,
} from './lessonMutations';
import {
  applyLessonPatch,
  createLessonSnapshot,
  mergeGenerationRespectingLocks,
  pushSnapshotToDraft,
  rollbackLessonToSnapshot,
  toggleFieldLock,
} from './lessonPatchEngine';
import { evaluateQualityPassport } from './qualityPassport';
import { buildStepAwareAuraContext } from '../utils/auraContext';
import { validateWorkspaceBackupPayload } from '../utils/indexedDbStorage';

function createNormalizedFixture(): LessonDraft {
  const base = createDemoLessonDraft();
  const migrated = migrateLessonDraft(base).draft;

  // Add a canonical source and bind the first worksheet task to an existing core activity
  const src: SourceRecord = {
    id: 'src-peter-ukaz',
    title: 'Указ об учреждении коллегий (1718)',
    materialType: 'adapted_document',
    verificationStatus: 'supported',
    allowedUsage: 'factual_evidence',
    attribution: 'ПСЗРИ, Т. V, № 3129 (адаптированный фрагмент)',
    excerpt: 'Повелевается учредить коллегии вместо приказов для порядка в управлении.',
  };

  let draft = upsertSourceRecord(migrated, src);
  const firstCoreAct = (draft.learningActivities ?? []).find((a) => a.branchType === 'core');
  assert.ok(firstCoreAct, 'Fixture must have at least one core LearningActivity');

  const task: WorksheetTask = {
    id: 'task-canonical-1',
    level: 'Базовый',
    title: 'Анализ указа о коллегиях',
    activityId: firstCoreAct.id,
    sourceId: src.id,
    instruction: 'Сравните приказы и коллегии по фрагменту указа.',
    answerHint: 'Коллегиальное принятие решений и чёткое разделение функций.',
    linkedOutcomeIds: [firstCoreAct.outcomeIds[0] ?? 'R1'],
  };

  const taskRes = upsertWorksheetTask(draft, task);
  assert.equal(taskRes.ok, true);
  draft = taskRes.draft;

  return draft;
}

test('1. Канонический источник данных и синхронизация производных полей через lessonMutations', () => {
  let draft = createNormalizedFixture();
  const firstStage = draft.stages[0];
  const firstOutcome = (draft.learningOutcomes ?? [])[0];
  assert.ok(firstStage && firstOutcome);

  // Update canonical outcome text -> derived goals.subjectResults syncs automatically without losing ID
  draft = upsertLearningOutcome(draft, {
    ...firstOutcome,
    text: 'Обновленный канонический предметный результат с диагностируемым глаголом',
  });
  assert.equal(
    draft.goals.subjectResults.includes(
      'Обновленный канонический предметный результат с диагностируемым глаголом'
    ),
    true
  );
  assert.equal(draft.learningOutcomes?.[0].id, firstOutcome.id);

  // Add a second core activity on stage 0 -> stage.durationMinutes derives strictly from core activities
  const coreActOnStage0 = (draft.learningActivities ?? []).find(
    (a) => a.stageId === firstStage.id && a.branchType === 'core'
  );
  assert.ok(coreActOnStage0);

  const addActRes = upsertLearningActivity(draft, {
    ...coreActOnStage0,
    id: 'act-stage0-extra',
    order: 2,
    title: 'Мини-практикум на этапе 1',
    minutes: 4,
  });
  assert.equal(addActRes.ok, true);
  draft = addActRes.draft;

  const updatedStage0 = draft.stages.find((s) => s.id === firstStage.id);
  assert.equal(updatedStage0?.durationMinutes, coreActOnStage0.minutes + 4);

  // Deleting canonical source cleanly removes sourceId/sourceRecord from tasks & activities
  draft = deleteSourceRecord(draft, 'src-peter-ukaz');
  const task = draft.materials.worksheetTasks.find((t) => t.id === 'task-canonical-1');
  assert.equal(task?.sourceId, null);
  assert.equal(task?.sourceRecord, undefined);
  assert.equal(validateGraphIntegrity(draft).isValid, true);
});

test('2. Связь WorksheetTask <-> LearningActivity по стабильному ID и предсказуемое удаление/перепривязка', () => {
  let draft = createNormalizedFixture();
  const coreActs = (draft.learningActivities ?? []).filter((a) => a.branchType === 'core');
  assert.ok(coreActs.length >= 2);
  const [act1, act2] = coreActs;

  // Reject binding to non-existent activityId
  const invalidBind = bindWorksheetTaskToActivity(draft, 'task-canonical-1', 'act-does-not-exist');
  assert.equal(invalidBind.ok, false);

  // Valid binding by stable ID succeeds and appears transitively in AlignmentMatrix
  const validBind = bindWorksheetTaskToActivity(draft, 'task-canonical-1', act1.id);
  assert.equal(validBind.ok, true);
  draft = validBind.draft;

  // Renaming/reordering the activity does NOT break WorksheetTask.activityId
  const renamedActRes = upsertLearningActivity(draft, {
    ...act1,
    title: 'Полностью переименованная учебная активность',
    order: 99,
  });
  assert.equal(renamedActRes.ok, true);
  draft = renamedActRes.draft;
  assert.equal(
    draft.materials.worksheetTasks.find((t) => t.id === 'task-canonical-1')?.activityId,
    act1.id
  );
  assert.equal(validateGraphIntegrity(draft).isValid, true);

  // Check impact report before deletion
  const impact = computeActivityDependencyImpact(draft, act1.id);
  assert.equal(impact.affectedTaskIds.includes('task-canonical-1'), true);

  // Policy A: rebind task to act2 upon deleting act1
  const reboundDraft = deleteLearningActivity(draft, act1.id, {
    taskPolicy: 'rebind',
    rebindToActivityId: act2.id,
  });
  assert.equal(
    reboundDraft.materials.worksheetTasks.find((t) => t.id === 'task-canonical-1')?.activityId,
    act2.id
  );
  assert.equal(validateGraphIntegrity(reboundDraft).isValid, true);

  // Policy B: unlink task (activityId = null) upon deleting act1
  const unlinkedDraft = deleteLearningActivity(draft, act1.id, { taskPolicy: 'unlink' });
  assert.equal(
    unlinkedDraft.materials.worksheetTasks.find((t) => t.id === 'task-canonical-1')?.activityId,
    null
  );
  assert.equal(validateGraphIntegrity(unlinkedDraft).isValid, true);

  // Verify deleting an outcome also cleans all outcome references cleanly
  const firstOutcomeId = draft.learningOutcomes?.[0]?.id ?? 'R1';
  const cleanedOutcomeDraft = deleteLearningOutcome(draft, firstOutcomeId);
  assert.equal(validateGraphIntegrity(cleanedOutcomeDraft).isValid, true);
});

test('3. Расширенный AdaptiveBranch: альтернативные и параллельные активности по стабильным ID', () => {
  let draft = createNormalizedFixture();
  const stage2 = draft.stages[1] ?? draft.stages[0];
  const baseAct = (draft.learningActivities ?? []).find(
    (a) => a.stageId === stage2.id && a.branchType === 'core'
  );
  assert.ok(baseAct);

  const coreTimingBefore = computeHonestTimingReport(draft).activitiesMinutes;

  // Create an alternative activity (replaces baseAct for struggling students) and a parallel activity (concurrent role track)
  const altAct: LearningActivity = {
    ...baseAct,
    id: 'act-alt-scaffold',
    title: 'Работа по опорному алгоритму (альтернатива)',
    minutes: baseAct.minutes,
    branchType: 'alternative',
  };
  const parallelAct: LearningActivity = {
    ...baseAct,
    id: 'act-par-role-critic',
    title: 'Параллельная группа критиков источников',
    minutes: baseAct.minutes,
    branchType: 'parallel',
  };

  draft = upsertLearningActivity(draft, altAct).draft;
  draft = upsertLearningActivity(draft, parallelAct).draft;

  const altBranch: AdaptiveBranch = {
    id: 'branch-alt-1',
    branchMode: 'alternative',
    differentiationAxis: 'difficulty',
    triggerCondition: 'struggling',
    targetStageId: stage2.id,
    baseActivityId: baseAct.id,
    alternativeActivityIds: [altAct.id],
    parallelActivityIds: [],
    adaptationPlan: 'Переход на структурированную карточку с пошаговой подсказкой.',
    preservedOutcomeIds: baseAct.outcomeIds.slice(0, 1),
  };

  const parallelBranch: AdaptiveBranch = {
    id: 'branch-par-role-1',
    branchMode: 'parallel',
    differentiationAxis: 'role',
    triggerCondition: 'role_differentiation',
    targetStageId: stage2.id,
    baseActivityId: baseAct.id,
    alternativeActivityIds: [],
    parallelActivityIds: [parallelAct.id],
    roleTag: 'Критики-источниковеды',
    adaptationPlan: 'Параллельный анализ контраргументов во время общей групповой работы.',
    preservedOutcomeIds: baseAct.outcomeIds.slice(0, 1),
  };

  assert.equal(upsertAdaptiveBranch(draft, altBranch).ok, true);
  draft = upsertAdaptiveBranch(draft, altBranch).draft;
  assert.equal(upsertAdaptiveBranch(draft, parallelBranch).ok, true);
  draft = upsertAdaptiveBranch(draft, parallelBranch).draft;

  // Reject branch referencing non-existent activity ID
  const invalidBranch = upsertAdaptiveBranch(draft, {
    ...altBranch,
    id: 'branch-bad',
    alternativeActivityIds: ['act-ghost'],
  });
  assert.equal(invalidBranch.ok, false);

  // Honest timing MUST NOT double-count alternative/parallel branches into core 45-min total
  const timing = computeHonestTimingReport(draft);
  assert.equal(timing.activitiesMinutes, coreTimingBefore);
  assert.equal(timing.alternativeBranchMinutes, altAct.minutes);
  assert.equal(timing.parallelBranchMinutes, parallelAct.minutes);
  assert.equal(timing.parallelOverflows.length, 0);
  assert.equal(validateGraphIntegrity(draft).isValid, true);

  // Parallel activity exceeding base window MUST be flagged in parallelOverflows
  const overflowDraft = upsertLearningActivity(draft, {
    ...parallelAct,
    minutes: baseAct.minutes + 5,
  }).draft;
  assert.equal(computeHonestTimingReport(overflowDraft).parallelOverflows.length, 1);

  // Deleting parallelAct cleans branch.parallelActivityIds without leaving dangling IDs
  const afterDelParallel = deleteLearningActivity(draft, parallelAct.id);
  const updatedParBranch = afterDelParallel.adaptiveBranches?.find((b) => b.id === 'branch-par-role-1');
  assert.deepEqual(updatedParBranch?.parallelActivityIds, []);
  assert.equal(validateGraphIntegrity(afterDelParallel).isValid, true);
});

test('4. Стабильные ID этапов: переименование этапа не ломает связи, QualityPassport и AuraContext', () => {
  let draft = createNormalizedFixture();
  const stage = draft.stages[1] ?? draft.stages[0];

  // Attach an in-lesson advanced material strictly by targetStageId
  const advMatId = 'adv-fishbone-stable';
  draft = {
    ...draft,
    materials: {
      ...draft.materials,
      advancedMaterials: [
        {
          id: advMatId,
          type: 'fishbone',
          title: 'Фишбоун: Цена реформ',
          summary: 'Анализ причин и последствий',
          sections: [{ heading: 'Причины', items: ['Военные расходы'] }],
          teacherGuide: 'Обсудить в группах',
          integrationMode: 'in_lesson',
          targetStageId: stage.id,
          estimatedMinutes: 6,
          fishboneData: {
            problem: 'Почему реформы вызвали сопротивление?',
            causes: ['Налоги'],
            facts: ['Подушная подать 1718–1724'],
            openStudentPrompt: 'Сделайте собственный аргументированный вывод.',
            teacherModelConclusion: 'Модернизация требовала мобилизации ресурсов.',
          },
        },
      ],
    },
  };
  const bindMat = bindAdvancedMaterialToStage(draft, advMatId, stage.id);
  assert.equal(bindMat.ok, true);
  draft = bindMat.draft;

  // Record a CoDesignSession decision bound to stage.id
  draft = recordCoDesignDecision(draft, {
    phase: 'align',
    actor: 'joint',
    summary: 'Усилить аргументацию на этапе исследования источников',
    rationale: 'Для отработки УУД анализа источников',
    relatedStageIds: [stage.id],
  }).draft;

  // Rename stage title dramatically!
  const newStageTitle = 'Абсолютно новое авторское название этапа №2';
  const renamed = renameStage(draft, stage.id, newStageTitle);
  assert.equal(renamed.ok, true);
  draft = renamed.draft;

  // 1. Referential integrity remains 100% valid
  assert.equal(validateGraphIntegrity(draft).isValid, true);

  // 2. QualityPassport L1.2 & L1.4b still recognize the in-lesson tool bound by stageId
  const passport = evaluateQualityPassport(draft);
  const timingCheck = passport.allItems.find((i) => i.id === 'l1_honest_timing');
  const integrityCheck = passport.allItems.find((i) => i.id === 'l1_referential_integrity');
  assert.equal(integrityCheck?.status, 'pass');
  assert.equal(timingCheck?.summary.includes('не привязаны к этапу'), false);

  // 3. AlignmentMatrix resolves the NEW live stageTitle via stageId
  const matrix = computeAlignmentMatrix(draft);
  const hasNewStageTitle = matrix.some((row) =>
    row.activities.some((a) => a.stageId === stage.id && a.stageTitle === newStageTitle)
  );
  assert.equal(hasNewStageTitle, true);

  // 4. CoDesignSession query by stageId still finds the decision and resolves NEW title in AuraContext
  assert.equal(getDecisionsForEntity(draft.coDesignSession, 'stage', stage.id).length, 1);
  const formattedDecisions = formatActiveCoDesignDecisionsForAura(draft);
  assert.equal(formattedDecisions.some((line) => line.includes(newStageTitle)), true);

  const auraCtx = buildStepAwareAuraContext(draft, 4);
  assert.equal(auraCtx.stepDigest.includes(`[${stage.id}] ${newStageTitle}`), true);
  assert.equal(auraCtx.stepDigest.includes('Журнал решений CoDesignSession'), true);
});

test('5. Защита авторских/ручных полей от автоматических патчей и миграции', () => {
  let draft = createNormalizedFixture();
  const authorGoal = 'Авторская цель учителя, защищённая замком.';
  draft = {
    ...draft,
    goals: { ...draft.goals, mainGoal: authorGoal },
  };
  draft = toggleFieldLock(draft, 'goals.mainGoal');

  const currentRev = draft.revisionId ?? 1;

  // 1. Reject patch for another lessonId
  const wrongLessonPatch: LessonPatchProposal = {
    id: 'patch-wrong-lesson',
    targetLessonId: 'other-lesson-id',
    baseRevisionId: currentRev,
    summary: 'Чужой патч',
    rationale: 'test',
    changes: [{ fieldPath: 'concept.bigIdea', label: 'Идея', before: '', after: 'Новая идея' }],
    createdAt: new Date().toISOString(),
  };
  assert.equal(applyLessonPatch(draft, wrongLessonPatch).ok, false);

  // 2. Reject stale revisionId
  const stalePatch: LessonPatchProposal = {
    ...wrongLessonPatch,
    id: 'patch-stale',
    targetLessonId: draft.id,
    baseRevisionId: currentRev - 1,
  };
  assert.equal(applyLessonPatch(draft, stalePatch).ok, false);

  // 3. Block locked field while applying unlocked field & logging in CoDesignSession
  const mixedPatch: LessonPatchProposal = {
    id: 'patch-mixed',
    targetLessonId: draft.id,
    baseRevisionId: currentRev,
    summary: 'Уточнение большой идеи и попытка изменить цель',
    rationale: 'Проверка замков',
    changes: [
      { fieldPath: 'goals.mainGoal', label: 'Главная цель', before: authorGoal, after: 'Взломанная цель' },
      { fieldPath: 'concept.bigIdea', label: 'Большая идея', before: draft.concept.bigIdea, after: 'Согласованная большая идея' },
    ],
    createdAt: new Date().toISOString(),
  };
  const patchRes = applyLessonPatch(draft, mixedPatch, undefined, { recordInJournal: true });
  assert.equal(patchRes.ok, true);
  assert.deepEqual(patchRes.blockedLockedPaths, ['goals.mainGoal']);
  assert.deepEqual(patchRes.appliedPaths, ['concept.bigIdea']);
  assert.equal(patchRes.draft.goals.mainGoal, authorGoal);
  assert.equal(patchRes.draft.concept.bigIdea, 'Согласованная большая идея');
  assert.equal(
    patchRes.draft.coDesignSession?.decisions.some((d) => d.patchId === 'patch-mixed'),
    true
  );

  // 4. Bulk regeneration via mergeGenerationRespectingLocks also protects locked fields
  const regenRes = mergeGenerationRespectingLocks(
    patchRes.draft,
    [
      { fieldPath: 'goals.mainGoal', value: 'Перезаписанная генерацией цель' },
      { fieldPath: 'concept.problemQuestion', value: 'Новый открытый проблемный вопрос?' },
    ],
    'Тест генерации'
  );
  assert.equal(regenRes.draft.goals.mainGoal, authorGoal);
  assert.deepEqual(regenRes.blockedLockedPaths, ['goals.mainGoal']);
  assert.equal(regenRes.draft.concept.problemQuestion, 'Новый открытый проблемный вопрос?');

  // 5. Migration of a locked v1 draft NEVER overwrites author-authored locked fields
  const lockedV1: Partial<LessonDraft> = {
    ...regenRes.draft,
    schemaVersion: 1,
    lockedFields: ['goals.mainGoal', 'goals.subjectResults'],
    goals: {
      ...regenRes.draft.goals,
      mainGoal: authorGoal,
      subjectResults: ['Ручной список результатов учителя'],
    },
  };
  const migratedLocked = migrateLessonDraft(lockedV1).draft;
  assert.equal(migratedLocked.goals.mainGoal, authorGoal);
  assert.deepEqual(migratedLocked.goals.subjectResults, ['Ручной список результатов учителя']);
  assert.equal(migratedLocked.lockedFields?.includes('goals.mainGoal'), true);
});

test('6. Снимки версий: сохранение и восстановление полной нормализованной модели и CoDesignSession', () => {
  let draft = createNormalizedFixture();
  const stage0 = draft.stages[0];
  const baseAct = (draft.learningActivities ?? []).find(
    (a) => a.stageId === stage0.id && a.branchType === 'core'
  );
  assert.ok(baseAct);

  // Add parallel activity + branch + CoDesign decision + lock before taking snapshot
  const parAct: LearningActivity = {
    ...baseAct,
    id: 'act-snap-par-1',
    title: 'Параллельная мини-задача для быстрых учеников',
    minutes: baseAct.minutes,
    branchType: 'parallel',
  };
  draft = upsertLearningActivity(draft, parAct).draft;
  draft = upsertAdaptiveBranch(draft, {
    id: 'branch-snap-1',
    branchMode: 'parallel',
    differentiationAxis: 'pace',
    triggerCondition: 'fast_finishers',
    targetStageId: stage0.id,
    baseActivityId: baseAct.id,
    alternativeActivityIds: [],
    parallelActivityIds: [parAct.id],
    adaptationPlan: 'Дополнительный первичный источник для углублённого анализа.',
    preservedOutcomeIds: baseAct.outcomeIds.slice(0, 1),
  }).draft;
  draft = toggleFieldLock(draft, 'concept.problemQuestion');
  const rec = recordCoDesignDecision(draft, {
    phase: 'align',
    actor: 'teacher',
    summary: 'Утверждено параллельное задание для быстрого темпа',
    relatedStageIds: [stage0.id],
    relatedActivityIds: [parAct.id],
  });
  draft = rec.draft;

  // Save full snapshot
  const snap = createLessonSnapshot(draft, 'Полный снимок модели перед рефакторингом');
  assert.equal(snap.schemaVersion, CURRENT_LESSON_SCHEMA_VERSION);
  assert.ok(snap.snapshot.adaptiveBranches?.some((b) => b.id === 'branch-snap-1'));
  assert.ok(snap.snapshot.coDesignSession?.decisions.some((d) => d.id === rec.decision.id));
  assert.ok(
    snap.snapshot.materials?.worksheetTasks.some(
      (t) => t.id === 'task-canonical-1' && t.activityId === baseAct.id
    )
  );
  assert.ok(snap.snapshot.sources?.some((s) => s.id === 'src-peter-ukaz'));
  assert.ok(snap.snapshot.lockedFields?.includes('concept.problemQuestion'));

  // Attach snapshot to versionHistory and then mutate/delete several entities
  draft = { ...draft, versionHistory: pushSnapshotToDraft(draft, 'Полный снимок модели') };
  const savedSnapId = draft.versionHistory![0].id;

  draft = deleteLearningActivity(draft, parAct.id);
  draft = deleteSourceRecord(draft, 'src-peter-ukaz');
  draft = supersedeCoDesignDecision(draft, rec.decision.id, 'Временно отменено');
  assert.equal(draft.sources?.some((s) => s.id === 'src-peter-ukaz'), false);

  // Restore from full snapshot -> entire normalized model MUST come back intact!
  const restored = rollbackLessonToSnapshot(draft, savedSnapId);
  assert.ok(restored);
  assert.equal(restored.schemaVersion, CURRENT_LESSON_SCHEMA_VERSION);
  assert.equal(validateGraphIntegrity(restored).isValid, true);
  assert.equal(restored.learningActivities?.some((a) => a.id === 'act-snap-par-1'), true);
  assert.equal(restored.adaptiveBranches?.some((b) => b.id === 'branch-snap-1'), true);
  assert.equal(restored.sources?.some((s) => s.id === 'src-peter-ukaz'), true);
  assert.equal(
    restored.materials.worksheetTasks.find((t) => t.id === 'task-canonical-1')?.activityId,
    baseAct.id
  );
  assert.equal(
    restored.coDesignSession?.decisions.find((d) => d.id === rec.decision.id)?.status,
    'agreed'
  );
  assert.equal(restored.lockedFields?.includes('concept.problemQuestion'), true);

  // Backup validation in indexedDbStorage preserves full version snapshots & CoDesignSession
  const backupCheck = validateWorkspaceBackupPayload({
    schemaVersion: 2,
    exportedAt: new Date().toISOString(),
    app: 'tehkarta-ai',
    lessons: [restored],
    lessonChats: {},
    classroomProfiles: [],
    postReflections: [],
    lessonCycles: [],
    customFindings: [],
  });
  assert.equal(backupCheck.ok, true);
  assert.equal(backupCheck.payload?.lessons[0].schemaVersion, CURRENT_LESSON_SCHEMA_VERSION);
  assert.ok((backupCheck.payload?.lessons[0].versionHistory?.length ?? 0) >= 1);
  assert.ok(backupCheck.payload?.lessons[0].coDesignSession);
});

test('7. Версионированная миграция черновиков v1 -> v2 -> v3 без потери пользовательского контента', () => {
  const legacyV1Draft = {
    id: 'legacy-v1-lesson',
    // No schemaVersion!
    updatedAt: '2025-10-01T10:00:00.000Z',
    subject: 'История',
    primaryTechnologyId: 'problem_based_learning_makhmutov',
    technologies: ['critical_thinking'],
    parameters: {
      grade: '9',
      durationMinutes: 45,
      topic: 'Заграничные походы русской армии 1813–1814 гг.',
      umk: 'УМК Торкунова',
      level: 'basic',
      inclusiveClass: false,
      inclusiveNotes: '',
      fgosLevel: 'ООО (5-9)',
      includeFipi: true,
      includeVpr: false,
      superObjective: 'Осознать цену мира и дипломатической ответственности.',
      textbookParagraph: 'Текст параграфа пользователя, который нельзя потерять.',
      workProgramRequirements: 'ФРП История',
      valueOrientations: 'Историческая память',
    },
    concept: {
      lessonMetaphor: 'Европейский конгресс',
      mainConflict: 'Военная победа vs политическое устройство Европы',
      problemQuestion: 'Почему заграничный поход 1813–1814 гг. изменил роль России в Европе?',
      bigIdea: 'Победа в войне не гарантирует прочного мира без дипломатии.',
    },
    goals: {
      mainGoal: 'Сформировать аргументированную оценку итогов походов 1813–1814 гг.',
      educationalTask: 'Проанализировать ключевые сражения и Венский конгресс.',
      developmentalTask: 'Развить анализ первоисточников.',
      upbringingTask: 'Способствовать формированию гражданской ответственности.',
      subjectResults: ['Характеризовать Битву народов под Лейпцигом (1813)'],
      cognitiveUud: ['Сравнивать позиции стран-участниц антинаполеоновской коалиции'],
      regulatoryUud: ['Планировать этапы работы с источником'],
      communicativeUud: ['Аргументировать точку зрения в группе'],
      personalResults: ['Осмысливать значение международного мира'],
    },
    // Legacy stages (no learningActivities!)
    stages: [
      {
        id: 'st-intro',
        title: '1. Создание проблемной ситуации',
        durationMinutes: 10,
        methodUsed: 'Проблемный диалог',
        workForm: 'Фронтальная',
        teacherActivity: 'Предлагает противоречивые оценки похода 1813 г.',
        studentActivity: 'Формулируют проблемный вопрос.',
        uudFormed: 'Познавательные УУД',
        expectedOutcome: 'Сформулирована проблема урока',
      },
      {
        id: 'st-research',
        title: '2. Исследование источников в группах',
        durationMinutes: 35,
        methodUsed: 'Анализ документов',
        workForm: 'Групповая',
        teacherActivity: 'Организует работу с документами.',
        studentActivity: 'Сопоставляют манифесты и карту.',
        uudFormed: 'Коммуникативные УУД',
        expectedOutcome: 'Аргументированный вывод',
      },
    ],
    // Legacy adaptive branch with targetActivityId only
    adaptiveBranches: [
      {
        id: 'legacy-br-1',
        triggerCondition: 'struggling',
        targetActivityId: 'act-st-research-1',
        adaptationPlan: 'Выдать опорную таблицу сравнения коалиций.',
        preservedOutcomeIds: ['R1'],
      },
    ],
    materials: {
      worksheetTasks: [
        {
          id: 'legacy-task-1',
          level: 'Базовый',
          title: 'Анализ Калишского воззвания',
          sourceMaterial: 'Фрагмент Калишского воззвания 1813 г.',
          sourceRecord: {
            id: 'src-kalish',
            title: 'Калишское воззвание 1813 г.',
            materialType: 'adapted_document',
            verificationStatus: 'supported',
            allowedUsage: 'factual_evidence',
            attribution: 'Калишское воззвание М.И. Кутузова, март 1813 г.',
            excerpt: 'Фрагмент Калишского воззвания 1813 г.',
          },
          instruction: 'Определите цели провозглашённого похода.',
          answerHint: 'Освобождение европейских народов от власти Наполеона.',
        },
      ],
      groupActivityTitle: 'Дипломатический совет',
      groupActivityDescription: '4 группы готовят аргументы.',
      glossary: [],
      miniQuiz: [],
      homeworkBasic: 'Прочитать параграф.',
      homeworkCreative: 'Подготовить карту похода.',
      criteria: [],
      reflection: {
        techniqueName: '3-2-1',
        format: 'Карточка',
        prompts: ['Главный вывод?'],
        teacherNote: 'Собрать карточки.',
      },
      advancedMaterials: [
        {
          id: 'legacy-adv-1',
          type: 'timeline',
          title: 'Лента времени 1813–1815',
          summary: 'Хронология кампании',
          sections: [{ heading: '1813', items: ['Лейпциг'] }],
          teacherGuide: 'Сверить даты.',
          integrationMode: 'in_lesson',
          // Legacy title-based stage reference!
          targetStageTitle: '2. Исследование источников в группах',
          estimatedMinutes: 5,
        },
      ],
    },
  } as unknown as Partial<LessonDraft>;

  const res = migrateLessonDraft(legacyV1Draft);
  assert.equal(res.fromVersion, 1);
  assert.equal(res.toVersion, CURRENT_LESSON_SCHEMA_VERSION);
  assert.deepEqual(res.appliedSteps, ['v1->v2', 'v2->v3']);

  const migrated = res.draft;
  // User content preserved 100%
  assert.equal(
    migrated.parameters.textbookParagraph,
    'Текст параграфа пользователя, который нельзя потерять.'
  );
  assert.equal(
    migrated.goals.mainGoal,
    'Сформировать аргументированную оценку итогов походов 1813–1814 гг.'
  );

  // Canonical outcomes, activities & sources synthesized
  assert.equal((migrated.learningOutcomes?.length ?? 0), 5);
  assert.equal((migrated.learningActivities?.length ?? 0), 2);
  assert.equal(migrated.sources?.some((s) => s.id === 'src-kalish'), true);
  assert.equal(migrated.materials.worksheetTasks[0].sourceId, 'src-kalish');

  // Legacy targetStageTitle migrated to stable targetStageId!
  assert.equal(migrated.materials.advancedMaterials[0].targetStageId, 'st-research');

  // Legacy AdaptiveBranch upgraded with branchMode, differentiationAxis, baseActivityId & arrays
  const upBranch = migrated.adaptiveBranches?.[0];
  assert.ok(upBranch);
  assert.equal(upBranch.branchMode, 'remedial');
  assert.equal(upBranch.differentiationAxis, 'difficulty');
  assert.equal(upBranch.baseActivityId, 'act-st-research-1');
  assert.equal(upBranch.targetStageId, 'st-research');
  assert.deepEqual(upBranch.alternativeActivityIds, []);
  assert.deepEqual(upBranch.parallelActivityIds, []);

  // CoDesignSession initialized and graph 100% valid
  assert.ok(migrated.coDesignSession);
  assert.equal(migrated.coDesignSession.lessonId, 'legacy-v1-lesson');
  assert.equal(validateGraphIntegrity(migrated).isValid, true);

  // Migration is idempotent on second pass
  const secondPass = migrateLessonDraft(migrated);
  assert.equal(secondPass.fromVersion, CURRENT_LESSON_SCHEMA_VERSION);
  assert.deepEqual(secondPass.appliedSteps, []);
  assert.equal(validateGraphIntegrity(secondPass.draft).isValid, true);
});
