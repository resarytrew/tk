import type {
  AdaptiveBranch,
  AdaptiveBranchMode,
  AdaptiveDifferentiationAxis,
  AdaptiveTriggerCondition,
  AdvancedMaterialItem,
  CoDesignDecisionEntry,
  ExpertReview,
  ExpertReviewTarget,
  LessonDraft,
  LessonStage,
  LessonVersionSnapshot,
  SourceRecord,
  WorksheetTask,
} from '../types/lesson';
import { createEmptyDraft } from '../data/catalogs';
import { createEmptyAiUsage } from '../utils/aiUsage';
import { ensureCoDesignSession } from './coDesignJournal';
import {
  ensureLearningActivities,
  ensureNormalizedOutcomes,
  ensureNormalizedSources,
  resolveBranchBaseActivityId,
} from './lessonGraph';
import { synchronizeDerivedFields } from './lessonMutations';

export const CURRENT_LESSON_SCHEMA_VERSION = 3;

export interface LessonMigrationResult {
  draft: LessonDraft;
  fromVersion: number;
  toVersion: number;
  appliedSteps: string[];
  warnings: string[];
}

function inferBranchDefaults(trigger: AdaptiveTriggerCondition | string): {
  branchMode: AdaptiveBranchMode;
  differentiationAxis: AdaptiveDifferentiationAxis;
  triggerCondition: AdaptiveTriggerCondition;
} {
  switch (trigger) {
    case 'fast_finishers':
      return {
        branchMode: 'extension',
        differentiationAxis: 'pace',
        triggerCondition: 'fast_finishers',
      };
    case 'time_shortage':
      return {
        branchMode: 'time_compression',
        differentiationAxis: 'time_budget',
        triggerCondition: 'time_shortage',
      };
    case 'role_differentiation':
      return {
        branchMode: 'parallel',
        differentiationAxis: 'role',
        triggerCondition: 'role_differentiation',
      };
    case 'alternative_path':
      return {
        branchMode: 'alternative',
        differentiationAxis: 'alternative_activity',
        triggerCondition: 'alternative_path',
      };
    default:
      return {
        branchMode: 'remedial',
        differentiationAxis: 'difficulty',
        triggerCondition: 'struggling',
      };
  }
}

function normalizeBaseFields(raw: Partial<LessonDraft> | null | undefined): LessonDraft {
  const base = createEmptyDraft();
  if (!raw || typeof raw !== 'object') {
    return {
      ...base,
      schemaVersion: CURRENT_LESSON_SCHEMA_VERSION,
      revisionId: 1,
    };
  }

  const rawParams = raw.parameters ?? ({} as Partial<LessonDraft['parameters']>);
  const rawConcept = raw.concept ?? ({} as Partial<LessonDraft['concept']>);
  const rawGoals = raw.goals ?? ({} as Partial<LessonDraft['goals']>);
  const rawSubjectContent = raw.subjectContent ?? ({} as Partial<LessonDraft['subjectContent']>);
  const rawMaterials = raw.materials ?? ({} as Partial<LessonDraft['materials']>);
  const rawReflection =
    rawMaterials.reflection ?? ({} as Partial<LessonDraft['materials']['reflection']>);
  const rawExtras = raw.fgosExtras ?? ({} as Partial<LessonDraft['fgosExtras']>);
  const rawPres = raw.presentation ?? ({} as Partial<LessonDraft['presentation']>);

  // Guarantee unique stable stage IDs
  const seenStageIds = new Set<string>();
  const normalizedStages: LessonStage[] = Array.isArray(raw.stages)
    ? raw.stages.map((s, idx) => {
        const candidateId =
          typeof s?.id === 'string' && s.id.trim() ? s.id.trim() : `stage-${idx + 1}`;
        let uniqueId = candidateId;
        let suffix = 2;
        while (seenStageIds.has(uniqueId)) {
          uniqueId = `${candidateId}-${suffix}`;
          suffix += 1;
        }
        seenStageIds.add(uniqueId);

        return {
          id: uniqueId,
          title: typeof s?.title === 'string' ? s.title : '',
          stageGoal: typeof s?.stageGoal === 'string' ? s.stageGoal : '',
          durationMinutes: Number.isFinite(Number(s?.durationMinutes))
            ? Number(s.durationMinutes)
            : 0,
          methodUsed: typeof s?.methodUsed === 'string' ? s.methodUsed : '',
          workForm: typeof s?.workForm === 'string' ? s.workForm : 'Фронтальная',
          teacherActivity: typeof s?.teacherActivity === 'string' ? s.teacherActivity : '',
          studentActivity: typeof s?.studentActivity === 'string' ? s.studentActivity : '',
          uudFormed: typeof s?.uudFormed === 'string' ? s.uudFormed : '',
          expectedOutcome: typeof s?.expectedOutcome === 'string' ? s.expectedOutcome : '',
          linkedOutcomeIds: Array.isArray(s?.linkedOutcomeIds) ? [...s.linkedOutcomeIds] : undefined,
        };
      })
    : [];

  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : base.id,
    schemaVersion:
      Number.isFinite(Number(raw.schemaVersion)) && Number(raw.schemaVersion) >= 1
        ? Number(raw.schemaVersion)
        : 1,
    revisionId:
      Number.isFinite(Number(raw.revisionId)) && Number(raw.revisionId) >= 1
        ? Number(raw.revisionId)
        : 1,
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : base.updatedAt,
    subject: typeof raw.subject === 'string' ? raw.subject : base.subject,
    agent: {
      ...base.agent,
      ...(raw.agent && typeof raw.agent === 'object' ? raw.agent : {}),
    },
    primaryTechnologyId:
      typeof raw.primaryTechnologyId === 'string' && raw.primaryTechnologyId
        ? raw.primaryTechnologyId
        : base.primaryTechnologyId,
    technologies: Array.isArray(raw.technologies) ? [...raw.technologies] : base.technologies,
    parameters: {
      ...base.parameters,
      ...rawParams,
      grade: typeof rawParams.grade === 'string' ? rawParams.grade : base.parameters.grade,
      topic: typeof rawParams.topic === 'string' ? rawParams.topic : base.parameters.topic,
      umk: typeof rawParams.umk === 'string' ? rawParams.umk : base.parameters.umk,
      inclusiveNotes:
        typeof rawParams.inclusiveNotes === 'string'
          ? rawParams.inclusiveNotes
          : base.parameters.inclusiveNotes,
      superObjective:
        typeof rawParams.superObjective === 'string'
          ? rawParams.superObjective
          : base.parameters.superObjective,
      textbookParagraph:
        typeof rawParams.textbookParagraph === 'string'
          ? rawParams.textbookParagraph
          : base.parameters.textbookParagraph,
      workProgramRequirements:
        typeof rawParams.workProgramRequirements === 'string'
          ? rawParams.workProgramRequirements
          : base.parameters.workProgramRequirements,
      valueOrientations:
        typeof rawParams.valueOrientations === 'string'
          ? rawParams.valueOrientations
          : base.parameters.valueOrientations,
      durationMinutes: Number.isFinite(Number(rawParams.durationMinutes))
        ? Number(rawParams.durationMinutes)
        : base.parameters.durationMinutes,
    },
    concept: {
      lessonMetaphor:
        typeof rawConcept.lessonMetaphor === 'string'
          ? rawConcept.lessonMetaphor
          : base.concept.lessonMetaphor,
      mainConflict:
        typeof rawConcept.mainConflict === 'string'
          ? rawConcept.mainConflict
          : base.concept.mainConflict,
      problemQuestion:
        typeof rawConcept.problemQuestion === 'string'
          ? rawConcept.problemQuestion
          : base.concept.problemQuestion,
      bigIdea:
        typeof rawConcept.bigIdea === 'string' ? rawConcept.bigIdea : base.concept.bigIdea,
    },
    goals: {
      mainGoal: typeof rawGoals.mainGoal === 'string' ? rawGoals.mainGoal : base.goals.mainGoal,
      educationalTask:
        typeof rawGoals.educationalTask === 'string'
          ? rawGoals.educationalTask
          : base.goals.educationalTask,
      developmentalTask:
        typeof rawGoals.developmentalTask === 'string'
          ? rawGoals.developmentalTask
          : base.goals.developmentalTask,
      upbringingTask:
        typeof rawGoals.upbringingTask === 'string'
          ? rawGoals.upbringingTask
          : base.goals.upbringingTask,
      subjectResults: Array.isArray(rawGoals.subjectResults) ? [...rawGoals.subjectResults] : [],
      cognitiveUud: Array.isArray(rawGoals.cognitiveUud) ? [...rawGoals.cognitiveUud] : [],
      regulatoryUud: Array.isArray(rawGoals.regulatoryUud) ? [...rawGoals.regulatoryUud] : [],
      communicativeUud: Array.isArray(rawGoals.communicativeUud)
        ? [...rawGoals.communicativeUud]
        : [],
      personalResults: Array.isArray(rawGoals.personalResults) ? [...rawGoals.personalResults] : [],
    },
    learningOutcomes: Array.isArray(raw.learningOutcomes) ? [...raw.learningOutcomes] : undefined,
    entryDiagnostic:
      raw.entryDiagnostic && typeof raw.entryDiagnostic === 'object' ? raw.entryDiagnostic : null,
    learningEvidences: Array.isArray(raw.learningEvidences) ? [...raw.learningEvidences] : [],
    formativeCheckpoints: Array.isArray(raw.formativeCheckpoints)
      ? [...raw.formativeCheckpoints]
      : [],
    learningActivities: Array.isArray(raw.learningActivities) ? [...raw.learningActivities] : [],
    adaptiveBranches: Array.isArray(raw.adaptiveBranches) ? [...raw.adaptiveBranches] : [],
    classOrganization:
      raw.classOrganization && typeof raw.classOrganization === 'object'
        ? raw.classOrganization
        : {
            groupCount: 4,
            roles: ['Спикер', 'Аналитик источников', 'Критик-оппонент', 'Хронометрист'],
            primaryWorkForm: 'Групповая + индивидуальный вывод',
            notes: '',
          },
    sources: Array.isArray(raw.sources) ? [...raw.sources] : [],
    subjectContent: {
      keyConcepts: Array.isArray(rawSubjectContent.keyConcepts)
        ? [...rawSubjectContent.keyConcepts]
        : [],
      keyPersonalities: Array.isArray(rawSubjectContent.keyPersonalities)
        ? [...rawSubjectContent.keyPersonalities]
        : [],
      keyDates: Array.isArray(rawSubjectContent.keyDates) ? [...rawSubjectContent.keyDates] : [],
      lessonPlanOutline: Array.isArray(rawSubjectContent.lessonPlanOutline)
        ? [...rawSubjectContent.lessonPlanOutline]
        : [],
      validatorNotes: Array.isArray(rawSubjectContent.validatorNotes)
        ? [...rawSubjectContent.validatorNotes]
        : [],
      groundingSourceMode: rawSubjectContent.groundingSourceMode,
      groundingCitations: Array.isArray(rawSubjectContent.groundingCitations)
        ? [...rawSubjectContent.groundingCitations]
        : [],
      evidenceRecords: Array.isArray(rawSubjectContent.evidenceRecords)
        ? [...rawSubjectContent.evidenceRecords]
        : [],
    },
    selectedFindingIds: Array.isArray(raw.selectedFindingIds) ? [...raw.selectedFindingIds] : [],
    methods: Array.isArray(raw.methods) ? [...raw.methods] : [],
    stages: normalizedStages,
    materials: {
      worksheetTasks: Array.isArray(rawMaterials.worksheetTasks)
        ? [...rawMaterials.worksheetTasks]
        : [],
      groupActivityTitle:
        typeof rawMaterials.groupActivityTitle === 'string'
          ? rawMaterials.groupActivityTitle
          : base.materials.groupActivityTitle,
      groupActivityDescription:
        typeof rawMaterials.groupActivityDescription === 'string'
          ? rawMaterials.groupActivityDescription
          : base.materials.groupActivityDescription,
      glossary: Array.isArray(rawMaterials.glossary) ? [...rawMaterials.glossary] : [],
      miniQuiz: Array.isArray(rawMaterials.miniQuiz) ? [...rawMaterials.miniQuiz] : [],
      homeworkBasic:
        typeof rawMaterials.homeworkBasic === 'string'
          ? rawMaterials.homeworkBasic
          : base.materials.homeworkBasic,
      homeworkCreative:
        typeof rawMaterials.homeworkCreative === 'string'
          ? rawMaterials.homeworkCreative
          : base.materials.homeworkCreative,
      criteria: Array.isArray(rawMaterials.criteria) ? [...rawMaterials.criteria] : [],
      reflection: {
        techniqueName:
          typeof rawReflection.techniqueName === 'string'
            ? rawReflection.techniqueName
            : base.materials.reflection.techniqueName,
        format:
          typeof rawReflection.format === 'string'
            ? rawReflection.format
            : base.materials.reflection.format,
        prompts: Array.isArray(rawReflection.prompts)
          ? [...rawReflection.prompts]
          : base.materials.reflection.prompts,
        teacherNote:
          typeof rawReflection.teacherNote === 'string'
            ? rawReflection.teacherNote
            : base.materials.reflection.teacherNote,
      },
      advancedMaterials: Array.isArray(rawMaterials.advancedMaterials)
        ? [...rawMaterials.advancedMaterials]
        : [],
      sources: Array.isArray(rawMaterials.sources) ? [...rawMaterials.sources] : [],
    },
    presentation: {
      theme: rawPres.theme ?? base.presentation.theme,
      slides: Array.isArray(rawPres.slides) ? [...rawPres.slides] : [],
    },
    fgosExtras: {
      lessonType:
        typeof rawExtras.lessonType === 'string'
          ? rawExtras.lessonType
          : base.fgosExtras.lessonType,
      equipment: Array.isArray(rawExtras.equipment)
        ? [...rawExtras.equipment]
        : base.fgosExtras.equipment,
      digitalResources: Array.isArray(rawExtras.digitalResources)
        ? [...rawExtras.digitalResources]
        : base.fgosExtras.digitalResources,
      interdisciplinaryLinks:
        typeof rawExtras.interdisciplinaryLinks === 'string'
          ? rawExtras.interdisciplinaryLinks
          : base.fgosExtras.interdisciplinaryLinks,
      methodologicalSummary:
        typeof rawExtras.methodologicalSummary === 'string'
          ? rawExtras.methodologicalSummary
          : base.fgosExtras.methodologicalSummary,
    },
    aiUsage:
      raw.aiUsage && typeof raw.aiUsage === 'object'
        ? {
            ...createEmptyAiUsage(),
            ...raw.aiUsage,
            lastRequest:
              raw.aiUsage.lastRequest && typeof raw.aiUsage.lastRequest === 'object'
                ? raw.aiUsage.lastRequest
                : null,
          }
        : createEmptyAiUsage(),
    aiAudit: raw.aiAudit && typeof raw.aiAudit === 'object' ? raw.aiAudit : null,
    expertReviews:
      raw.expertReviews && typeof raw.expertReviews === 'object'
        ? { ...(raw.expertReviews as Partial<Record<ExpertReviewTarget, ExpertReview>>) }
        : {},
    syncMeta: raw.syncMeta && typeof raw.syncMeta === 'object' ? { ...raw.syncMeta } : {},
    lockedFields: Array.isArray(raw.lockedFields) ? [...raw.lockedFields] : [],
    authorOverrides: Array.isArray(raw.authorOverrides) ? [...raw.authorOverrides] : [],
    versionHistory: Array.isArray(raw.versionHistory) ? [...raw.versionHistory] : [],
    coDesignSession:
      raw.coDesignSession && typeof raw.coDesignSession === 'object'
        ? raw.coDesignSession
        : null,
    rehearsal: raw.rehearsal && typeof raw.rehearsal === 'object' ? raw.rehearsal : null,
    reviewAnnotations: Array.isArray(raw.reviewAnnotations) ? [...raw.reviewAnnotations] : [],
    classroomProfileId:
      typeof raw.classroomProfileId === 'string' ? raw.classroomProfileId : undefined,
    cycleId: typeof raw.cycleId === 'string' ? raw.cycleId : undefined,
  };
}

/**
 * Step 1 (v1 -> v2):
 * - Synthesizes canonical LearningOutcomes & LearningActivities without overwriting user content
 * - Extracts inline sourceRecords into canonical `draft.sources`
 * - Resolves legacy `advancedMaterials[].targetStageTitle` into stable `targetStageId`
 */
function migrateV1ToV2(draft: LessonDraft, warnings: string[]): LessonDraft {
  const outcomes = ensureNormalizedOutcomes(draft);
  const withOutcomes: LessonDraft = { ...draft, learningOutcomes: outcomes };
  const activities =
    draft.stages.length > 0 ? ensureLearningActivities(withOutcomes) : draft.learningActivities ?? [];

  // Canonical sources extraction
  const canonicalSources: SourceRecord[] = ensureNormalizedSources(withOutcomes);
  const sourcesById = new Map(canonicalSources.map((s) => [s.id, s]));

  const migratedTasks: WorksheetTask[] = (draft.materials?.worksheetTasks ?? []).map((task) => {
    const resolvedSourceId = task.sourceId?.trim() || task.sourceRecord?.id?.trim() || null;
    if (resolvedSourceId && sourcesById.has(resolvedSourceId)) {
      return {
        ...task,
        sourceId: resolvedSourceId,
        sourceRecord: sourcesById.get(resolvedSourceId),
      };
    }
    return {
      ...task,
      sourceId: null,
    };
  });

  // Migrate legacy AdvancedMaterialItem.targetStageTitle -> stable targetStageId
  const stageByLowerTitle = new Map(
    (draft.stages ?? []).map((s) => [s.title.trim().toLowerCase(), s.id])
  );
  const stageIdSet = new Set((draft.stages ?? []).map((s) => s.id));

  const migratedAdvanced: AdvancedMaterialItem[] = (draft.materials?.advancedMaterials ?? []).map(
    (item) => {
      if (item.targetStageId && stageIdSet.has(item.targetStageId)) {
        return item;
      }
      const legacyTitle = (item.targetStageTitle ?? '').trim().toLowerCase();
      if (legacyTitle) {
        // Exact title match first, then substring fallback for numbered stage titles
        const exactId = stageByLowerTitle.get(legacyTitle);
        const partialMatch =
          exactId ??
          (draft.stages ?? []).find(
            (s) =>
              s.title.trim().toLowerCase().includes(legacyTitle) ||
              legacyTitle.includes(s.title.trim().toLowerCase())
          )?.id;

        if (partialMatch) {
          return {
            ...item,
            targetStageId: partialMatch,
          };
        }
        warnings.push(
          `Миграция v1→v2: не удалось сопоставить этап "${item.targetStageTitle}" для инструмента "${item.title}".`
        );
      }
      return {
        ...item,
        targetStageId: item.targetStageId && stageIdSet.has(item.targetStageId) ? item.targetStageId : null,
      };
    }
  );

  return {
    ...withOutcomes,
    schemaVersion: 2,
    learningActivities: activities,
    sources: canonicalSources,
    materials: {
      ...draft.materials,
      sources: canonicalSources,
      worksheetTasks: migratedTasks,
      advancedMaterials: migratedAdvanced,
    },
  };
}

/**
 * Step 2 (v2 -> v3):
 * - Normalizes WorksheetTask.activityId against live LearningActivity IDs
 * - Upgrades AdaptiveBranch to support alternativeActivityIds & parallelActivityIds by ID
 * - Initializes structured CoDesignSession decision journal (migrating accepted ExpertReviews idempotently)
 * - Stamps schemaVersion on versionHistory snapshots
 */
function migrateV2ToV3(draft: LessonDraft, warnings: string[]): LessonDraft {
  const stageIds = new Set((draft.stages ?? []).map((s) => s.id));
  const activities =
    draft.stages.length > 0 ? ensureLearningActivities(draft) : draft.learningActivities ?? [];
  const activitiesById = new Map(activities.map((a) => [a.id, a]));
  const outcomeIds = new Set(ensureNormalizedOutcomes(draft).map((o) => o.id));

  // 1. Validate WorksheetTask.activityId (keep valid IDs, nullify dangling IDs safely)
  const migratedTasks: WorksheetTask[] = (draft.materials?.worksheetTasks ?? []).map((task) => {
    const actId = typeof task.activityId === 'string' && task.activityId.trim() ? task.activityId.trim() : null;
    if (actId && !activitiesById.has(actId)) {
      warnings.push(
        `Миграция v2→v3: задание "${task.id}" ссылалось на отсутствующую активность "${actId}"; связь сброшена.`
      );
      return { ...task, activityId: null };
    }
    return { ...task, activityId: actId };
  });

  // 2. Upgrade AdaptiveBranch to rich ID-based branching model
  const migratedBranches: AdaptiveBranch[] = (draft.adaptiveBranches ?? []).map((rawBranch, idx) => {
    const defaults = inferBranchDefaults(rawBranch.triggerCondition);
    const rawBase = resolveBranchBaseActivityId(rawBranch);
    const validBase = rawBase && activitiesById.has(rawBase) ? rawBase : null;
    if (rawBase && !validBase) {
      warnings.push(
        `Миграция v2→v3: ветвление "${rawBranch.id}" ссылалось на отсутствующую активность "${rawBase}"; ссылка очищена.`
      );
    }

    const rawAlt = Array.isArray(rawBranch.alternativeActivityIds)
      ? rawBranch.alternativeActivityIds
      : [];
    const rawPar = Array.isArray(rawBranch.parallelActivityIds)
      ? rawBranch.parallelActivityIds
      : [];

    const validAlt = rawAlt.filter((id) => activitiesById.has(id));
    const validPar = rawPar.filter((id) => activitiesById.has(id));

    const inferredStageId =
      rawBranch.targetStageId && stageIds.has(rawBranch.targetStageId)
        ? rawBranch.targetStageId
        : validBase
        ? activitiesById.get(validBase)?.stageId
        : undefined;

    return {
      id: typeof rawBranch.id === 'string' && rawBranch.id.trim() ? rawBranch.id : `branch-${idx + 1}`,
      branchMode: rawBranch.branchMode ?? defaults.branchMode,
      differentiationAxis: rawBranch.differentiationAxis ?? defaults.differentiationAxis,
      triggerCondition: rawBranch.triggerCondition ?? defaults.triggerCondition,
      targetStageId: inferredStageId,
      baseActivityId: validBase,
      targetActivityId: validBase ?? undefined,
      alternativeActivityIds: validAlt,
      parallelActivityIds: validPar,
      roleTag: rawBranch.roleTag,
      adaptationPlan: typeof rawBranch.adaptationPlan === 'string' ? rawBranch.adaptationPlan : '',
      preservedOutcomeIds: (rawBranch.preservedOutcomeIds ?? []).filter((oid) =>
        outcomeIds.has(oid)
      ),
    };
  });

  // 3. Ensure CoDesignSession & idempotently import accepted ExpertReviews if session is fresh
  const session = ensureCoDesignSession(draft);
  if (session.decisions.length === 0 && draft.expertReviews) {
    const imported: CoDesignDecisionEntry[] = [];
    for (const rev of Object.values(draft.expertReviews)) {
      if (!rev || rev.teacherDecision === 'pending') continue;
      imported.push({
        id: `migrated-rev-${rev.target}-${rev.sourceHash || 'legacy'}`,
        timestamp: rev.reviewedAt || draft.updatedAt,
        phase: 'align',
        actor: rev.teacherDecision === 'accepted' ? 'joint' : 'teacher',
        status: 'agreed',
        summary:
          rev.teacherDecision === 'accepted'
            ? `Согласована экспертиза блока «${rev.target}»: ${rev.summary}`
            : `Авторская редакция сохранена для блока «${rev.target}»`,
        rationale: rev.summary,
        entityRefs: [{ type: 'lesson', id: draft.id }],
        relatedStageIds: [],
        relatedActivityIds: [],
        relatedOutcomeIds: [],
        expertMode: rev.expertMode,
      });
    }
    if (imported.length > 0) {
      session.decisions = imported;
    }
  }

  // 4. Normalize versionHistory schemaVersion metadata
  const migratedHistory: LessonVersionSnapshot[] = (draft.versionHistory ?? []).map((snap) => ({
    ...snap,
    schemaVersion:
      Number.isFinite(Number(snap.schemaVersion)) && Number(snap.schemaVersion) >= 1
        ? Number(snap.schemaVersion)
        : 1,
  }));

  return {
    ...draft,
    schemaVersion: CURRENT_LESSON_SCHEMA_VERSION,
    learningActivities: activities,
    adaptiveBranches: migratedBranches,
    coDesignSession: session,
    versionHistory: migratedHistory,
    materials: {
      ...draft.materials,
      worksheetTasks: migratedTasks,
    },
  };
}

/**
 * Versioned step-by-step migrator for LessonDrafts.
 * - Detects `schemaVersion` (defaulting legacy drafts without one to v1)
 * - Runs deterministic additive steps v1 -> v2 -> v3
 * - Preserves 100% of user-authored content and `lockedFields`
 * - Synchronizes derived fields from the canonical single source of truth
 */
export function migrateLessonDraft(
  raw: Partial<LessonDraft> | null | undefined
): LessonMigrationResult {
  const warnings: string[] = [];
  const appliedSteps: string[] = [];

  let working = normalizeBaseFields(raw);
  const fromVersion = working.schemaVersion ?? 1;

  if (fromVersion > CURRENT_LESSON_SCHEMA_VERSION) {
    warnings.push(
      `Черновик имеет более новую версию схемы (v${fromVersion} > v${CURRENT_LESSON_SCHEMA_VERSION}). Пользовательские данные сохранены без понижения.`
    );
    return {
      draft: synchronizeDerivedFields(working),
      fromVersion,
      toVersion: fromVersion,
      appliedSteps,
      warnings,
    };
  }

  if (fromVersion < 2) {
    working = migrateV1ToV2(working, warnings);
    appliedSteps.push('v1->v2');
  }

  if ((working.schemaVersion ?? 1) < 3) {
    working = migrateV2ToV3(working, warnings);
    appliedSteps.push('v2->v3');
  }

  working = synchronizeDerivedFields({
    ...working,
    schemaVersion: CURRENT_LESSON_SCHEMA_VERSION,
  });

  return {
    draft: working,
    fromVersion,
    toVersion: CURRENT_LESSON_SCHEMA_VERSION,
    appliedSteps,
    warnings,
  };
}

/**
 * Restores and migrates a LessonVersionSnapshot (whether full v3 snapshot or legacy partial v1/v2 snapshot)
 * into a fully normalized, referentially intact LessonDraft while keeping `id` and `versionHistory`.
 */
export function restoreAndMigrateSnapshot(
  currentDraft: LessonDraft,
  targetSnapshot: LessonVersionSnapshot,
  nextVersionHistory: LessonVersionSnapshot[]
): LessonDraft {
  const payload = targetSnapshot.snapshot ?? {};
  const snapSchemaVersion =
    targetSnapshot.schemaVersion ?? payload.schemaVersion ?? 1;

  const mergedRaw: Partial<LessonDraft> = {
    ...currentDraft,
    ...structuredClone(payload),
    id: currentDraft.id,
    schemaVersion: snapSchemaVersion,
    revisionId: (currentDraft.revisionId ?? 1) + 1,
    updatedAt: new Date().toISOString(),
    versionHistory: nextVersionHistory,
  };

  return migrateLessonDraft(mergedRaw).draft;
}
