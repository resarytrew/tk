import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookMarked,
  Check,
  Download,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { AuraSidebar } from './components/AuraSidebar';
import { LibraryModal } from './components/LibraryModal';
import { Step1SubjectAgent } from './components/Step1SubjectAgent';
import { Step2Parameters } from './components/Step2Parameters';
import { Step3Goals } from './components/Step3Goals';
import { Step4ContentPlan } from './components/Step4ContentPlan';
import { Step5Materials, type MaterialsTab } from './components/Step5Materials';
import { Step6LessonMap } from './components/Step6LessonMap';
import { StepIndicator } from './components/StepIndicator';
import { TeacherWorkspaceModal } from './components/TeacherWorkspaceModal';
import {
  createDemoLessonDraft,
  createEmptyDraft,
  WIZARD_STEPS,
} from './data/catalogs';
import { getDefaultExpertModeForStep, getExpertReviewTargetSpec } from './data/auraExpertModes';
import { DEFAULT_PEDAGOGICAL_FINDINGS } from './data/pedagogicalModels';
import { recordCoDesignDecision } from './domain/coDesignJournal';
import { ensureNormalizedOutcomes } from './domain/lessonGraph';
import {
  deleteAdaptiveBranch,
  deleteLearningActivity,
  synchronizeDerivedFields,
  upsertAdaptiveBranch,
  upsertLearningActivity,
} from './domain/lessonMutations';
import {
  applyLessonPatch,
  mergeGenerationRespectingLocks,
  pushSnapshotToDraft,
  rollbackLessonToSnapshot,
  toggleFieldLock,
} from './domain/lessonPatchEngine';
import {
  checkNormativeAlignment,
  generateAdvancedMaterial,
  generateBackwardDesign,
  generateContentAndPlan,
  generateContentScope,
  generateFgosSummary,
  generateGoals,
  generateLessonRehearsal,
  generateMaterialsAndAssessment,
  generatePresentation,
  generateSubjectContent,
  generateSuperObjective,
  improveLessonStage,
  recommendTechnologies,
  runAiMethodologicalAudit,
  runStageExpertReview,
  sendAuraChatMessage,
  subscribeAiUsage,
  subscribePiiRedaction,
  verifySubjectClaims,
} from './services/aiClient';
import type {
  AdaptiveBranch,
  AdvancedMaterialItem,
  AdvancedMaterialType,
  AssessmentCriterion,
  AuraExpertModeId,
  ChatMessage,
  ClassOrganizationModel,
  ClassroomProfile,
  CoDesignPhase,
  EntryDiagnostic,
  ExpertReviewProposal,
  ExpertReviewTarget,
  FormativeCheckpoint,
  LearningActivity,
  LearningEvidence,
  LearningOutcome,
  LessonCycle,
  LessonDraft,
  LessonPatchProposal,
  LessonStage,
  MemoryObservation,
  PedagogicalFinding,
  PeerReviewAnnotation,
  PostLessonReflection,
  StepId,
  TeacherProfile,
  TechnologyRecommendation,
} from './types/lesson';
import { accumulateAiUsage, createEmptyAiUsage } from './utils/aiUsage';
import {
  createDefaultTeacherProfile,
  deleteLessonFromIdb,
  exportFullWorkspaceBackup,
  loadActiveLessonIdFromIdb,
  loadAllLessonsFromIdb,
  loadClassroomProfilesFromIdb,
  loadCustomFindingsFromIdb,
  loadLessonChatFromIdb,
  loadLessonCyclesFromIdb,
  loadPostReflectionsFromIdb,
  loadTeacherProfileFromIdb,
  migrateLegacyLocalStorageToIdb,
  restoreValidatedWorkspaceBackup,
  saveClassroomProfilesToIdb,
  saveCustomFindingsToIdb,
  saveLessonChatToIdb,
  saveLessonCyclesToIdb,
  saveLessonToIdb,
  savePostReflectionsToIdb,
  saveTeacherProfileToIdb,
  type WorkspaceBackupPayload,
} from './utils/indexedDbStorage';
import {
  buildDefaultMethodsForTechnologies,
  computeGoalsHash,
  computeLessonAuditHash,
  computeStagesHash,
  computeTargetHash,
  isExpertReviewStale,
  mergeTeacherAndAiMethods,
  normalizeLessonDraft,
  validateStep,
} from './utils/lessonLogic';
import { buildSlideFromAdvancedMaterial } from './utils/presentationLogic';
import { exportDraftAsJsonBackup, safeSaveJsonToStorage } from './utils/safeStorage';
import { exportLessonToWord } from './utils/wordExport';

const STORAGE_CURRENT_KEY = 'tehkarta_ai_current_draft_v1';
const STORAGE_LIBRARY_KEY = 'tehkarta_ai_saved_library_v1';
const STORAGE_FINDINGS_KEY = 'tehkarta_ai_findings_library_v1';

const INITIAL_AURA_MESSAGE: ChatMessage = {
  id: 'aura-welcome',
  role: 'assistant',
  content:
    'Привет! Я Аура — ваш AI-партнёр по педагогическому дизайну. Выберите предмет, режим совместной работы и технологии — и мы пошагово спроектируем содержательную технологическую карту урока по ФГОС с обратным дизайном и проверкой фактов.',
  timestamp: new Date().toISOString(),
  stepContext: 1,
};

function inferMaxStep(normalized: LessonDraft): StepId {
  return normalized.stages.length
    ? 6
    : normalized.goals.mainGoal
    ? 4
    : normalized.parameters.topic
    ? 3
    : normalized.subject
    ? 2
    : 1;
}

function loadInitialDraft(): { draft: LessonDraft; initialStep: StepId; maxStep: StepId } {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1' || params.get('demo') === '1') {
      return { draft: createDemoLessonDraft(), initialStep: 1, maxStep: 6 };
    }
    try {
      const saved = window.localStorage.getItem(STORAGE_CURRENT_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<LessonDraft>;
        if (parsed && typeof parsed === 'object') {
          const normalized = synchronizeDerivedFields(normalizeLessonDraft(parsed));
          return { draft: normalized, initialStep: 1, maxStep: inferMaxStep(normalized) };
        }
      }
    } catch {
      // Ignore corrupted localStorage
    }
  }
  return { draft: createEmptyDraft(), initialStep: 1, maxStep: 1 };
}

function loadSavedLibrary(): LessonDraft[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_LIBRARY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.map((d: Partial<LessonDraft>) => synchronizeDerivedFields(normalizeLessonDraft(d)))
      : [];
  } catch {
    return [];
  }
}

function loadFindingsLibrary(): PedagogicalFinding[] {
  if (typeof window === 'undefined') return DEFAULT_PEDAGOGICAL_FINDINGS;
  try {
    const raw = window.localStorage.getItem(STORAGE_FINDINGS_KEY);
    if (!raw) return DEFAULT_PEDAGOGICAL_FINDINGS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_PEDAGOGICAL_FINDINGS;
    const customOnly = parsed.filter((f: PedagogicalFinding) => f && f.isCustom);
    return [...customOnly, ...DEFAULT_PEDAGOGICAL_FINDINGS];
  } catch {
    return DEFAULT_PEDAGOGICAL_FINDINGS;
  }
}

export default function App() {
  const initial = loadInitialDraft();
  const [draft, setDraft] = useState<LessonDraft>(initial.draft);
  const [currentStep, setCurrentStep] = useState<StepId>(initial.initialStep);
  const [maxReachedStep, setMaxReachedStep] = useState<StepId>(initial.maxStep);
  // Criteria-first backward design: Step 5 opens on Assessment Criteria tab by default
  const [step5InitialTab, setStep5InitialTab] = useState<MaterialsTab>('assessment');
  const [savedLibrary, setSavedLibrary] = useState<LessonDraft[]>(loadSavedLibrary);
  const [findingsLibrary, setFindingsLibrary] = useState<PedagogicalFinding[]>(loadFindingsLibrary);

  // Teacher Profile, Classroom Profiles, Cycles & Post-Lesson Reflections (IndexedDB-backed)
  const [teacherProfile, setTeacherProfile] = useState<TeacherProfile>(createDefaultTeacherProfile);
  const [classroomProfiles, setClassroomProfiles] = useState<ClassroomProfile[]>([]);
  const [lessonCycles, setLessonCycles] = useState<LessonCycle[]>([]);
  const [postReflections, setPostReflections] = useState<PostLessonReflection[]>([]);
  const [idbHydrated, setIdbHydrated] = useState(false);

  // Modals & UI panels
  const [isLibraryOpen, setIsLibraryOpen] = useState(false);
  const [isWorkspaceOpen, setIsWorkspaceOpen] = useState(false);
  const [isAuraOpen, setIsAuraOpen] = useState(true);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [piiNotice, setPiiNotice] = useState<string | null>(null);
  const [techRecommendation, setTechRecommendation] = useState<TechnologyRecommendation | null>(
    null
  );

  // Loading & error states for AI actions
  const [loadingAction, setLoadingAction] = useState<string | null>(null);
  const [improvingStageId, setImprovingStageId] = useState<string | null>(null);
  const [generatingAdvancedType, setGeneratingAdvancedType] =
    useState<AdvancedMaterialType | null>(null);
  const [reviewingTarget, setReviewingTarget] = useState<ExpertReviewTarget | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);

  // Race-condition guard: track active draft ID + explicit draft switch session counter
  const activeDraftIdRef = useRef(draft.id);
  activeDraftIdRef.current = draft.id;
  const draftSessionRef = useRef(0);

  const isSameDraftSession = (reqDraftId: string, reqSession: number) =>
    activeDraftIdRef.current === reqDraftId && draftSessionRef.current === reqSession;

  // Aura Chat, Expert Mode & 7-phase CoDesignProtocol state
  const [activeExpertMode, setActiveExpertMode] = useState<AuraExpertModeId>(() =>
    getDefaultExpertModeForStep(initial.initialStep)
  );
  const [currentCoDesignPhase, setCurrentCoDesignPhase] = useState<CoDesignPhase>(
    () => initial.draft.coDesignSession?.currentPhase ?? 'diagnose'
  );
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([INITIAL_AURA_MESSAGE]);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const activeClassroomProfile =
    classroomProfiles.find((p) => p.id === draft.classroomProfileId) ?? null;

  const candidateObservationsCount = (teacherProfile.observations ?? []).filter(
    (o) => o.status === 'candidate'
  ).length;

  // Hydrate workspace from IndexedDB on mount (with one-time legacy migration)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await migrateLegacyLocalStorageToIdb();
        const [
          profile,
          classes,
          cycles,
          reflections,
          customFindings,
          idbLessons,
          activeLessonId,
        ] = await Promise.all([
          loadTeacherProfileFromIdb(),
          loadClassroomProfilesFromIdb(),
          loadLessonCyclesFromIdb(),
          loadPostReflectionsFromIdb(),
          loadCustomFindingsFromIdb(),
          loadAllLessonsFromIdb(),
          loadActiveLessonIdFromIdb(),
        ]);

        if (cancelled) return;

        setTeacherProfile(profile);
        setClassroomProfiles(classes);
        setLessonCycles(cycles);
        setPostReflections(reflections);

        if (customFindings.length > 0) {
          setFindingsLibrary((prev) => {
            const existingCustom = prev.filter((f) => f.isCustom);
            const mergedMap = new Map<string, PedagogicalFinding>();
            for (const f of [...customFindings, ...existingCustom]) {
              mergedMap.set(f.id, f);
            }
            return [...Array.from(mergedMap.values()), ...DEFAULT_PEDAGOGICAL_FINDINGS];
          });
        }

        // Merge saved library from IndexedDB with any legacy localStorage items
        if (idbLessons.length > 0) {
          setSavedLibrary((prev) => {
            const byId = new Map<string, LessonDraft>();
            for (const item of [...idbLessons, ...prev]) {
              byId.set(item.id, synchronizeDerivedFields(normalizeLessonDraft(item)));
            }
            return Array.from(byId.values()).sort((a, b) =>
              (b.updatedAt || '').localeCompare(a.updatedAt || '')
            );
          });

          const params =
            typeof window !== 'undefined'
              ? new URLSearchParams(window.location.search)
              : null;
          const isDemoParam =
            params?.get('autostart') === '1' || params?.get('demo') === '1';

          if (!isDemoParam && activeLessonId) {
            const active = idbLessons.find((l) => l.id === activeLessonId);
            if (active && (!initial.draft.parameters.topic || active.id === initial.draft.id)) {
              const norm = synchronizeDerivedFields(normalizeLessonDraft(active));
              setDraft(norm);
              setMaxReachedStep(inferMaxStep(norm));
              setCurrentCoDesignPhase(norm.coDesignSession?.currentPhase ?? 'diagnose');
            }
          }
        }

        const chatLessonId = activeLessonId ?? initial.draft.id;
        const storedChat = await loadLessonChatFromIdb(chatLessonId);
        if (!cancelled && storedChat.length > 0) {
          setChatMessages(storedChat);
        }
      } catch {
        // Fallback gracefully to localStorage/in-memory state
      } finally {
        if (!cancelled) {
          setIdbHydrated(true);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Persist current draft to IndexedDB + lightweight localStorage fallback
  useEffect(() => {
    const res = safeSaveJsonToStorage(STORAGE_CURRENT_KEY, draft);
    if (!res.ok || res.warning) {
      setStorageWarning(
        res.warning ??
          'Не удалось автосохранить черновик в память браузера. Рекомендуем скачать резервную копию (JSON).'
      );
    } else {
      setStorageWarning((prev) => (prev ? null : prev));
    }
    if (idbHydrated) {
      void saveLessonToIdb(draft).catch(() => {
        // IndexedDB error handled gracefully
      });
    }
  }, [draft, idbHydrated]);

  // Persist per-lesson chat history to IndexedDB
  useEffect(() => {
    if (!idbHydrated) return;
    void saveLessonChatToIdb(draft.id, chatMessages).catch(() => {});
  }, [draft.id, chatMessages, idbHydrated]);

  // Persist saved library safely
  useEffect(() => {
    const res = safeSaveJsonToStorage(STORAGE_LIBRARY_KEY, savedLibrary);
    if (!res.ok || res.warning) {
      setStorageWarning(
        res.warning ??
          'Память браузера переполнена при сохранении библиотеки карт. Скачайте резервную копию (JSON).'
      );
    }
  }, [savedLibrary]);

  // Persist personal findings library safely + IndexedDB
  useEffect(() => {
    const res = safeSaveJsonToStorage(STORAGE_FINDINGS_KEY, findingsLibrary);
    if (!res.ok || res.warning) {
      setStorageWarning(
        res.warning ??
          'Память браузера переполнена при сохранении библиотеки педагогических находок.'
      );
    }
    if (idbHydrated) {
      const customOnly = findingsLibrary.filter((f) => f.isCustom);
      void saveCustomFindingsToIdb(customOnly).catch(() => {});
    }
  }, [findingsLibrary, idbHydrated]);

  // Persist Teacher Profile, Classroom Profiles, Cycles, Post Reflections to IndexedDB
  useEffect(() => {
    if (!idbHydrated) return;
    void saveTeacherProfileToIdb(teacherProfile).catch(() => {});
  }, [teacherProfile, idbHydrated]);

  useEffect(() => {
    if (!idbHydrated) return;
    void saveClassroomProfilesToIdb(classroomProfiles).catch(() => {});
  }, [classroomProfiles, idbHydrated]);

  useEffect(() => {
    if (!idbHydrated) return;
    void saveLessonCyclesToIdb(lessonCycles).catch(() => {});
  }, [lessonCycles, idbHydrated]);

  useEffect(() => {
    if (!idbHydrated) return;
    void savePostReflectionsToIdb(postReflections).catch(() => {});
  }, [postReflections, idbHydrated]);

  // Auto-dismiss transient toast
  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 3500);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  // Accumulate real Gemini token usage for the active lesson draft
  useEffect(() => {
    return subscribeAiUsage((record) => {
      setDraft((prev) => ({
        ...prev,
        aiUsage: accumulateAiUsage(prev.aiUsage, record),
      }));
    });
  }, []);

  // Subscribe to client-side PII masking notifications
  useEffect(() => {
    return subscribePiiRedaction(({ totalRedactions, categories }) => {
      setPiiNotice(
        `Защита персональных данных: перед отправкой в ИИ автоматически замаскировано ${totalRedactions} фрагм. (${categories.join(', ')}).`
      );
    });
  }, []);

  const currentStepMeta = WIZARD_STEPS.find((s) => s.id === currentStep)!;

  const pushAuraNote = (content: string, stepContext: StepId) => {
    setChatMessages((prev) => [
      ...prev,
      {
        id: `aura-note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'assistant',
        content,
        timestamp: new Date().toISOString(),
        stepContext,
      },
    ]);
  };

  const updateDraft = (updater: (prev: LessonDraft) => LessonDraft) => {
    setValidationErrors([]);
    setAiError(null);
    setDraft((prev) =>
      synchronizeDerivedFields({
        ...updater(prev),
        revisionId: (prev.revisionId ?? 1) + 1,
        updatedAt: new Date().toISOString(),
      })
    );
  };

  const handleToggleTechnology = (techId: string) => {
    updateDraft((prev) => {
      const exists = prev.technologies.includes(techId);
      const nextTechs = exists
        ? prev.technologies.filter((id) => id !== techId)
        : [...prev.technologies, techId];
      return {
        ...prev,
        technologies: nextTechs,
      };
    });
  };

  const goToStep = (nextStep: StepId) => {
    setValidationErrors([]);
    setAiError(null);
    setCurrentStep(nextStep);
    setActiveExpertMode(getDefaultExpertModeForStep(nextStep));
    if (nextStep === 5) {
      setStep5InitialTab('assessment');
    }
    if (nextStep > maxReachedStep) {
      setMaxReachedStep(nextStep);
    }
    if (nextStep === 4 && draft.methods.length === 0) {
      updateDraft((prev) => ({
        ...prev,
        methods: buildDefaultMethodsForTechnologies(prev.technologies),
      }));
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNextStep = async () => {
    if (currentStep === 6) {
      try {
        const filename = await exportLessonToWord(draft);
        setToastMessage(`Файл ${filename} сохранён`);
      } catch (err) {
        setAiError(err instanceof Error ? err.message : 'Ошибка при экспорте в Word');
      }
      return;
    }

    const validation = validateStep(currentStep, draft);
    if (!validation.isValid) {
      setValidationErrors(validation.errors);
      return;
    }

    const next = (currentStep + 1) as StepId;
    goToStep(next);

    if (next === 2) {
      pushAuraNote(
        `Отличный выбор: предмет «${draft.subject}». Задайте класс, тему, проверьте соответствие ФОП/ФРП и зафиксируйте предварительные границы содержания на ${draft.parameters.durationMinutes} минут.`,
        2
      );
    } else if (next === 3) {
      pushAuraNote(
        `Параметры темы «${draft.parameters.topic}» приняты. Спроектируйте цели и сразу после них — входную диагностику, доказательства обучения и 0-балльные критерии до перехода к сценарию.`,
        3
      );
    }
  };

  const handlePrevStep = () => {
    if (currentStep > 1) {
      goToStep((currentStep - 1) as StepId);
    }
  };

  // ============================================================================
  // NEW RELEASE 1–4 DOMAIN & AI HANDLERS
  // ============================================================================

  const handleRecommendTechnologies = async () => {
    const reqDraftId = draft.id;
    const reqSession = draftSessionRef.current;
    setLoadingAction('recommend-tech');
    setAiError(null);
    try {
      const rec = await recommendTechnologies(draft);
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      setTechRecommendation(rec);
      pushAuraNote(
        `Подобрала связку технологий для предмета «${draft.subject || 'урока'}»: ${rec.rationale}`,
        1
      );
    } catch (err) {
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      setAiError(err instanceof Error ? err.message : 'Не удалось подобрать технологии.');
    } finally {
      if (isSameDraftSession(reqDraftId, reqSession)) {
        setLoadingAction(null);
      }
    }
  };

  const handleApplyTechRecommendation = (rec: TechnologyRecommendation) => {
    updateDraft((prev) => ({
      ...prev,
      primaryTechnologyId: rec.recommendedPrimaryId,
      technologies: rec.recommendedSupportingIds,
    }));
    setToastMessage('Рекомендованная связка технологий применена');
  };

  const handleCheckNormative = async (forceWebSearch = false) => {
    const reqDraftId = draft.id;
    const reqSession = draftSessionRef.current;
    setLoadingAction('normative');
    setAiError(null);
    try {
      const alignment = await checkNormativeAlignment(draft, { forceWebSearch });
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      updateDraft((prev) => ({
        ...prev,
        parameters: {
          ...prev.parameters,
          normativeAlignment: alignment,
          workProgramRequirements:
            prev.parameters.workProgramRequirements.trim() || alignment.frpSection || '',
        },
      }));
      pushAuraNote(
        alignment.gradeMatchStatus === 'dialogue_needed'
          ? `Проверила соответствие ФОП/ФРП (${alignment.schoolYear}). Обратите внимание на класс изучения темы (по ФОП: ${alignment.fopGrade}): ${alignment.notes || 'рекомендуем уточнить учебный контекст'} — решение остаётся за вами.`
          : `Соответствие ФОП/ФРП (${alignment.schoolYear}) проверено: ${alignment.frpSection || 'данные обновлены'}.`,
        2
      );
    } catch (err) {
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      setAiError(
        err instanceof Error ? err.message : 'Не удалось проверить соответствие ФОП/ФРП.'
      );
    } finally {
      if (isSameDraftSession(reqDraftId, reqSession)) {
        setLoadingAction(null);
      }
    }
  };

  const handleGenerateContentScope = async () => {
    const reqDraftId = draft.id;
    const reqSession = draftSessionRef.current;
    setLoadingAction('content-scope');
    setAiError(null);
    try {
      const scope = await generateContentScope(draft);
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      updateDraft((prev) => {
        const shouldSeedConcepts =
          prev.subjectContent.keyConcepts.length === 0 && scope.includedConcepts.length > 0;
        return {
          ...prev,
          parameters: {
            ...prev.parameters,
            contentScope: scope,
          },
          subjectContent: shouldSeedConcepts
            ? {
                ...prev.subjectContent,
                keyConcepts: [...scope.includedConcepts],
              }
            : prev.subjectContent,
        };
      });
      pushAuraNote(
        `Предварительные границы содержания определены: в урок вошли ${scope.includedConcepts.length} понятий, за рамки ${draft.parameters.durationMinutes} мин вынесено ${scope.excludedOutOfScope.length} избыточных сюжетов.`,
        2
      );
    } catch (err) {
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      setAiError(
        err instanceof Error ? err.message : 'Не удалось определить границы содержания.'
      );
    } finally {
      if (isSameDraftSession(reqDraftId, reqSession)) {
        setLoadingAction(null);
      }
    }
  };

  const handleToggleOutcomePriority = (outcomeId: string) => {
    updateDraft((prev) => {
      const outcomes = ensureNormalizedOutcomes(prev).map((o) =>
        o.id === outcomeId ? { ...o, isPriority: !o.isPriority } : o
      );
      return {
        ...prev,
        learningOutcomes: outcomes,
      };
    });
  };

  const handleChangeBackwardDesign = (patch: {
    entryDiagnostic?: EntryDiagnostic | null;
    learningEvidences?: LearningEvidence[];
    formativeCheckpoints?: FormativeCheckpoint[];
    criteria?: AssessmentCriterion[];
    learningOutcomes?: LearningOutcome[];
  }) => {
    updateDraft((prev) => ({
      ...prev,
      ...(patch.entryDiagnostic !== undefined ? { entryDiagnostic: patch.entryDiagnostic } : {}),
      ...(patch.learningEvidences !== undefined
        ? { learningEvidences: patch.learningEvidences }
        : {}),
      ...(patch.formativeCheckpoints !== undefined
        ? { formativeCheckpoints: patch.formativeCheckpoints }
        : {}),
      ...(patch.learningOutcomes !== undefined ? { learningOutcomes: patch.learningOutcomes } : {}),
      materials:
        patch.criteria !== undefined
          ? { ...prev.materials, criteria: patch.criteria }
          : prev.materials,
    }));
  };

  const handleGenerateBackwardDesign = async () => {
    const reqDraftId = draft.id;
    const reqSession = draftSessionRef.current;
    setLoadingAction('backward-design');
    setAiError(null);
    try {
      const result = await generateBackwardDesign(draft);
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      updateDraft((prev) => ({
        ...prev,
        versionHistory: pushSnapshotToDraft(prev, 'До генерации обратного дизайна'),
        entryDiagnostic: result.entryDiagnostic,
        learningEvidences: result.learningEvidences,
        formativeCheckpoints: result.formativeCheckpoints,
        materials: {
          ...prev.materials,
          criteria: result.criteria,
        },
      }));
      pushAuraNote(
        `Спроектировала расширенный обратный дизайн: входная диагностика (${result.entryDiagnostic.minutes} мин), ${result.learningEvidences.length} доказательств обучения, ${result.criteria.length} критериев с 0-балльным уровнем и ${result.formativeCheckpoints.length} точек формирующего оценивания.`,
        3
      );
    } catch (err) {
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      setAiError(
        err instanceof Error ? err.message : 'Не удалось спроектировать доказательства и критерии.'
      );
    } finally {
      if (isSameDraftSession(reqDraftId, reqSession)) {
        setLoadingAction(null);
      }
    }
  };

  const handleVerifyClaims = async () => {
    const reqDraftId = draft.id;
    const reqSession = draftSessionRef.current;
    setLoadingAction('verify-claims');
    setAiError(null);
    try {
      const evidenceRecords = await verifySubjectClaims(draft);
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      updateDraft((prev) => ({
        ...prev,
        subjectContent: {
          ...prev.subjectContent,
          evidenceRecords,
        },
      }));
      const confirmed = evidenceRecords.filter(
        (e) => e.verificationStatus === 'supported' && e.matchedFragmentVerified
      ).length;
      const unconfirmed = evidenceRecords.length - confirmed;
      pushAuraNote(
        `Верификация фактов по фрагментам завершена: подтверждено ${confirmed}, требуют проверки или уточнения — ${unconfirmed}.`,
        4
      );
    } catch (err) {
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      setAiError(err instanceof Error ? err.message : 'Не удалось верифицировать факты.');
    } finally {
      if (isSameDraftSession(reqDraftId, reqSession)) {
        setLoadingAction(null);
      }
    }
  };

  const handleToggleLock = (fieldPath: string) => {
    setDraft((prev) => {
      const next = toggleFieldLock(prev, fieldPath);
      const isNowLocked = (next.lockedFields ?? []).includes(fieldPath);
      setToastMessage(
        isNowLocked
          ? 'Поле защищено замком авторских правок — ИИ не сможет его перезаписать'
          : 'Замок авторских правок снят с поля'
      );
      return next;
    });
  };

  const handleChangeClassOrganization = (nextOrg: ClassOrganizationModel) => {
    updateDraft((prev) => ({
      ...prev,
      classOrganization: nextOrg,
    }));
  };

  const handleUpsertActivity = (activity: LearningActivity) => {
    setDraft((prev) => {
      const res = upsertLearningActivity(prev, activity);
      if (!res.ok) {
        setAiError(res.error ?? 'Не удалось сохранить учебную активность.');
        return prev;
      }
      return res.draft;
    });
  };

  const handleDeleteActivity = (activityId: string) => {
    setDraft((prev) => deleteLearningActivity(prev, activityId, { taskPolicy: 'unlink' }));
    setToastMessage('Учебная активность удалена, связанные задания отвязаны');
  };

  const handleUpsertAdaptiveBranch = (branch: AdaptiveBranch) => {
    setDraft((prev) => {
      const res = upsertAdaptiveBranch(prev, branch);
      if (!res.ok) {
        setAiError(res.error ?? 'Не удалось сохранить адаптивную ветку.');
        return prev;
      }
      return res.draft;
    });
  };

  const handleDeleteAdaptiveBranch = (branchId: string) => {
    setDraft((prev) => deleteAdaptiveBranch(prev, branchId));
    setToastMessage('Адаптивная ветка удалена');
  };

  const handleGenerateRehearsal = async () => {
    const reqDraftId = draft.id;
    const reqSession = draftSessionRef.current;
    setLoadingAction('rehearsal');
    setAiError(null);
    try {
      const rehearsal = await generateLessonRehearsal(draft, activeClassroomProfile);
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      updateDraft((prev) => ({
        ...prev,
        rehearsal,
      }));
      pushAuraNote(
        `Репетиция урока завершена: смоделировано ${rehearsal.scenarios.length} реальных сценария. ${rehearsal.timingRiskNote || ''}`,
        5
      );
    } catch (err) {
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      setAiError(err instanceof Error ? err.message : 'Не удалось провести репетицию урока.');
    } finally {
      if (isSameDraftSession(reqDraftId, reqSession)) {
        setLoadingAction(null);
      }
    }
  };

  const handleAddAuthorOverride = (checkId: string, rationale: string) => {
    updateDraft((prev) => {
      const existing = prev.authorOverrides ?? [];
      const nextOverride = {
        id: `ovr-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        checkId,
        rationale,
        createdAt: new Date().toISOString(),
      };
      const filtered = existing.filter((o) => o.checkId !== checkId);
      const nextDraft: LessonDraft = {
        ...prev,
        authorOverrides: [...filtered, nextOverride],
      };
      return recordCoDesignDecision(nextDraft, {
        phase: 'align',
        actor: 'teacher',
        status: 'agreed',
        summary: `Авторское решение педагога по проверке ${checkId}`,
        rationale,
        entityRefs: [{ type: 'lesson', id: prev.id }],
        revisionBefore: prev.revisionId ?? 1,
        revisionAfter: (prev.revisionId ?? 1) + 1,
      }).draft;
    });
    setToastMessage('Авторское решение зафиксировано в Паспорте качества');
  };

  const handleImportPeerReviewAnnotations = (annotations: PeerReviewAnnotation[]) => {
    updateDraft((prev) => {
      const existingById = new Map((prev.reviewAnnotations ?? []).map((a) => [a.id, a]));
      for (const ann of annotations) {
        existingById.set(ann.id, ann);
      }
      return {
        ...prev,
        reviewAnnotations: Array.from(existingById.values()),
      };
    });
    setToastMessage(`Импортировано замечаний рецензента: ${annotations.length}`);
  };

  const handleUpdatePeerAnnotationStatus = (
    annotationId: string,
    status: PeerReviewAnnotation['status']
  ) => {
    updateDraft((prev) => ({
      ...prev,
      reviewAnnotations: (prev.reviewAnnotations ?? []).map((a) =>
        a.id === annotationId ? { ...a, status } : a
      ),
    }));
  };

  const handleSavePostReflection = (
    reflection: Omit<PostLessonReflection, 'id' | 'lessonId'>
  ) => {
    const now = new Date().toISOString();
    const record: PostLessonReflection = {
      ...reflection,
      id: `refl-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      lessonId: draft.id,
      conductedAt: reflection.conductedAt || now,
    };
    setPostReflections((prev) => [record, ...prev]);

    // Create a candidate memory observation with provenance, date, and scope (requires teacher approval)
    if (reflection.nextTimeChanges.trim()) {
      const candidateObs: MemoryObservation = {
        id: `obs-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        tier: 'reflective',
        statement: reflection.nextTimeChanges.trim(),
        provenance: `Рефлексия урока «${draft.parameters.topic || draft.subject || 'Без темы'}» (${draft.parameters.grade || 'класс не указан'})`,
        createdAt: now,
        scope: draft.subject ? `subject:${draft.subject}` : 'global',
        status: 'candidate',
      };
      setTeacherProfile((prev) => ({
        ...prev,
        observations: [candidateObs, ...(prev.observations ?? [])],
        updatedAt: now,
      }));
    }

    setToastMessage(
      'Рефлексия сохранена; в «Профиле и базе» появилось наблюдение-кандидат для памяти Ауры'
    );
  };

  const handleApplyPatchProposal = (
    proposal: LessonPatchProposal,
    selectedFieldPaths: string[]
  ) => {
    const result = applyLessonPatch(draft, proposal, selectedFieldPaths, {
      recordInJournal: true,
      phase: currentCoDesignPhase,
    });
    if (!result.ok) {
      setAiError(result.conflictReason ?? 'Патч был отклонён защитой доменной модели.');
      return;
    }
    setDraft(result.draft);
    setCurrentCoDesignPhase('reflect');
    const blockedNote =
      result.blockedLockedPaths.length > 0
        ? ` (защищённые замком поля пропущены: ${result.blockedLockedPaths.join(', ')})`
        : '';
    setToastMessage(
      `Патч применён к ${result.appliedPaths.length} полям; снимок до правки сохранён${blockedNote}`
    );
  };

  const handleCreateSnapshot = (label: string) => {
    setDraft((prev) => ({
      ...prev,
      versionHistory: pushSnapshotToDraft(prev, label),
    }));
    setToastMessage(`Создан снимок версии: «${label}»`);
  };

  const handleRollbackSnapshot = (snapshotId: string) => {
    const restored = rollbackLessonToSnapshot(draft, snapshotId);
    if (!restored) {
      setAiError('Снимок версии не найден.');
      return;
    }
    setDraft(restored);
    setToastMessage('Карта урока восстановлена из выбранного снимка версии');
  };

  const handleRollbackLastSnapshot = () => {
    const latest = (draft.versionHistory ?? [])[0];
    if (!latest) {
      setToastMessage('Нет доступных снимков для отката');
      return;
    }
    handleRollbackSnapshot(latest.id);
  };

  const handleExportWorkspaceBackup = async () => {
    const allLessonsMap = new Map<string, LessonDraft>();
    for (const item of savedLibrary) {
      allLessonsMap.set(item.id, item);
    }
    allLessonsMap.set(draft.id, draft);

    const filename = await exportFullWorkspaceBackup({
      teacherProfile,
      classroomProfiles,
      lessons: Array.from(allLessonsMap.values()),
      postReflections,
      lessonCycles,
      customFindings: findingsLibrary.filter((f) => f.isCustom),
    });
    setToastMessage(`Полная резервная копия ${filename} скачана`);
  };

  const handleImportWorkspaceBackup = async (payload: WorkspaceBackupPayload) => {
    await restoreValidatedWorkspaceBackup(payload);
    setTeacherProfile(payload.teacherProfile);
    setClassroomProfiles(payload.classroomProfiles);
    setPostReflections(payload.postReflections);
    setLessonCycles(payload.lessonCycles);
    if (payload.customFindings.length > 0) {
      setFindingsLibrary([...payload.customFindings, ...DEFAULT_PEDAGOGICAL_FINDINGS]);
    }
    if (payload.lessons.length > 0) {
      setSavedLibrary(payload.lessons);
      const first = synchronizeDerivedFields(normalizeLessonDraft(payload.lessons[0]));
      setDraft(first);
      setMaxReachedStep(inferMaxStep(first));
    }
    setToastMessage(`База восстановлена: ${payload.lessons.length} карт и профиль педагога`);
  };

  // ============================================================================
  // EXISTING AI ACTION HANDLERS (UPGRADED WITH LOCKS & SNAPSHOTS)
  // ============================================================================

  const handleGenerateSuperObjective = async () => {
    const reqDraftId = draft.id;
    const reqSession = draftSessionRef.current;
    setLoadingAction('super-objective');
    setAiError(null);
    try {
      const result = await generateSuperObjective(draft);
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      updateDraft((prev) => ({
        ...prev,
        parameters: {
          ...prev.parameters,
          superObjective: result.superObjective,
        },
      }));
      if (result.rationale) {
        pushAuraNote(`Сверхзадача готова: ${result.rationale}`, 2);
      }
    } catch (err) {
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      setAiError(err instanceof Error ? err.message : 'Не удалось сгенерировать сверхзадачу.');
    } finally {
      if (isSameDraftSession(reqDraftId, reqSession)) {
        setLoadingAction(null);
      }
    }
  };

  const handleGenerateGoals = async () => {
    const reqDraftId = draft.id;
    const reqSession = draftSessionRef.current;
    setLoadingAction('goals');
    setAiError(null);
    try {
      const result = await generateGoals(draft);
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      setDraft((prev) => {
        const incoming: { fieldPath: string; value: unknown }[] = [];
        if (result.concept) {
          incoming.push(
            { fieldPath: 'concept.lessonMetaphor', value: result.concept.lessonMetaphor },
            { fieldPath: 'concept.mainConflict', value: result.concept.mainConflict },
            { fieldPath: 'concept.problemQuestion', value: result.concept.problemQuestion },
            { fieldPath: 'concept.bigIdea', value: result.concept.bigIdea }
          );
        }
        if (result.goals) {
          incoming.push(
            { fieldPath: 'goals.mainGoal', value: result.goals.mainGoal },
            { fieldPath: 'goals.subjectResults', value: result.goals.subjectResults },
            { fieldPath: 'goals.cognitiveUud', value: result.goals.cognitiveUud },
            { fieldPath: 'goals.regulatoryUud', value: result.goals.regulatoryUud },
            { fieldPath: 'goals.communicativeUud', value: result.goals.communicativeUud },
            { fieldPath: 'goals.personalResults', value: result.goals.personalResults }
          );
        }
        const merged = mergeGenerationRespectingLocks(
          prev,
          incoming,
          'До генерации целей и концепции'
        );
        // Refresh normalized learningOutcomes from updated goals
        const refreshed = normalizeLessonDraft({
          ...merged.draft,
          learningOutcomes: [],
        });
        if (merged.blockedLockedPaths.length > 0) {
          setToastMessage(
            `Цели обновлены; защищённые замком поля сохранены без изменений (${merged.blockedLockedPaths.length})`
          );
        }
        return synchronizeDerivedFields(refreshed);
      });
      pushAuraNote(
        'Концепция урока (Understanding by Design) и планируемые результаты ФГОС готовы. Отметьте приоритетные результаты и нажмите «Спроектировать доказательства и критерии» ниже.',
        3
      );
    } catch (err) {
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      setAiError(err instanceof Error ? err.message : 'Не удалось сгенерировать цели и результаты.');
    } finally {
      if (isSameDraftSession(reqDraftId, reqSession)) {
        setLoadingAction(null);
      }
    }
  };

  const handleGenerateSubjectContent = async () => {
    const reqDraftId = draft.id;
    const reqSession = draftSessionRef.current;
    setLoadingAction('subject-content');
    setAiError(null);
    try {
      const subjectContent = await generateSubjectContent(draft);
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      if (
        !subjectContent ||
        subjectContent.keyConcepts.length === 0 ||
        subjectContent.lessonPlanOutline.length === 0
      ) {
        throw new Error(
          'ИИ вернул пустое предметное ядро. Проверьте тему урока и повторите генерацию.'
        );
      }
      updateDraft((prev) => normalizeLessonDraft({ ...prev, subjectContent }));
      pushAuraNote(
        `Предметное ядро готово: выделено ${subjectContent.keyConcepts.length} ключевых понятий и ${subjectContent.lessonPlanOutline.length} пунктов плана содержания. Вы можете проверить факты по фрагментам источников.`,
        4
      );
    } catch (err) {
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      setAiError(err instanceof Error ? err.message : 'Не удалось сгенерировать предметное ядро.');
    } finally {
      if (isSameDraftSession(reqDraftId, reqSession)) {
        setLoadingAction(null);
      }
    }
  };

  const handleToggleFinding = (findingId: string) => {
    updateDraft((prev) => {
      const exists = prev.selectedFindingIds.includes(findingId);
      return {
        ...prev,
        selectedFindingIds: exists
          ? prev.selectedFindingIds.filter((id) => id !== findingId)
          : [...prev.selectedFindingIds, findingId],
      };
    });
  };

  const handleAddCustomFinding = (finding: Omit<PedagogicalFinding, 'id' | 'isCustom'>) => {
    const newItem: PedagogicalFinding = {
      ...finding,
      id: `custom-find-${Date.now()}`,
      isCustom: true,
    };
    setFindingsLibrary((prev) => [newItem, ...prev]);
    updateDraft((prev) => ({
      ...prev,
      selectedFindingIds: [...prev.selectedFindingIds, newItem.id],
    }));
    setToastMessage(`Находка «${newItem.name}» добавлена в библиотеку и включена в урок`);
  };

  const handleDeleteCustomFinding = (findingId: string) => {
    setFindingsLibrary((prev) => prev.filter((f) => f.id !== findingId));
    updateDraft((prev) => ({
      ...prev,
      selectedFindingIds: prev.selectedFindingIds.filter((id) => id !== findingId),
    }));
  };

  const handleGenerateContent = async () => {
    const reqDraftId = draft.id;
    const reqSession = draftSessionRef.current;
    setLoadingAction('content');
    setAiError(null);
    try {
      const activeFindings = findingsLibrary.filter((f) =>
        draft.selectedFindingIds.includes(f.id)
      );
      const { methods, stages, learningActivities, adaptiveBranches } =
        await generateContentAndPlan(draft, activeFindings);
      if (!isSameDraftSession(reqDraftId, reqSession)) return;

      setDraft((prev) => {
        const mergedMethods = Array.isArray(methods)
          ? mergeTeacherAndAiMethods(prev.methods, methods)
          : prev.methods;

        const incoming: { fieldPath: string; value: unknown }[] = [
          { fieldPath: 'methods', value: mergedMethods },
        ];
        if (Array.isArray(stages)) {
          incoming.push({ fieldPath: 'stages', value: stages });
        }
        if (Array.isArray(learningActivities) && learningActivities.length > 0) {
          incoming.push({ fieldPath: 'learningActivities', value: learningActivities });
        }
        if (Array.isArray(adaptiveBranches)) {
          incoming.push({ fieldPath: 'adaptiveBranches', value: adaptiveBranches });
        }

        const merged = mergeGenerationRespectingLocks(
          prev,
          incoming,
          'До генерации сценария и учебных активностей'
        );

        const nextDraft = synchronizeDerivedFields(normalizeLessonDraft(merged.draft));
        if (merged.blockedLockedPaths.length > 0) {
          setToastMessage('Сценарий защищён замком авторских правок — этапы не перезаписаны');
        }
        return {
          ...nextDraft,
          syncMeta: {
            ...(nextDraft.syncMeta ?? {}),
            stagesSourceHash: computeGoalsHash(nextDraft),
          },
        };
      });

      pushAuraNote(
        `Спроектировала ${(stages ?? []).length} этапов, ${(learningActivities ?? []).length} учебных активностей и ${(adaptiveBranches ?? []).length} адаптивных веток с учётом обратного дизайна и микрохронометража.`,
        4
      );
    } catch (err) {
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      setAiError(err instanceof Error ? err.message : 'Не удалось сгенерировать план урока.');
    } finally {
      if (isSameDraftSession(reqDraftId, reqSession)) {
        setLoadingAction(null);
      }
    }
  };

  const handleImproveStage = async (stage: LessonStage, instruction: string) => {
    const reqDraftId = draft.id;
    const reqSession = draftSessionRef.current;
    setImprovingStageId(stage.id);
    setAiError(null);
    try {
      const updated = await improveLessonStage({ draft, stage, instruction });
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      updateDraft((prev) => ({
        ...prev,
        versionHistory: pushSnapshotToDraft(prev, `До доработки этапа «${stage.title}»`),
        stages: prev.stages.map((s) => (s.id === stage.id ? { ...s, ...updated } : s)),
      }));
      setToastMessage(`Этап «${stage.title}» обновлён Аурой`);
    } catch (err) {
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      setAiError(err instanceof Error ? err.message : 'Не удалось улучшить этап урока.');
    } finally {
      if (isSameDraftSession(reqDraftId, reqSession)) {
        setImprovingStageId(null);
      }
    }
  };

  const handleGenerateMaterials = async () => {
    const reqDraftId = draft.id;
    const reqSession = draftSessionRef.current;
    setLoadingAction('materials');
    setAiError(null);
    try {
      const materials = await generateMaterialsAndAssessment(draft);
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      updateDraft((prev) => {
        const nextDraft = synchronizeDerivedFields(
          normalizeLessonDraft({
            ...prev,
            versionHistory: pushSnapshotToDraft(prev, 'До генерации материалов и критериев'),
            materials: {
              ...materials,
              advancedMaterials: prev.materials.advancedMaterials ?? [],
            },
          })
        );
        return {
          ...nextDraft,
          syncMeta: {
            ...(nextDraft.syncMeta ?? {}),
            materialsSourceHash: computeStagesHash(nextDraft),
          },
        };
      });
      pushAuraNote(
        'Комплект готов: критериальный рубрикатор с 0-балльным уровнем, разноуровневые задания рабочего листа с привязкой к учебным активностям и источникам, групповой кейс, глоссарий, экспресс-тест и рефлексия.',
        5
      );
    } catch (err) {
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      setAiError(err instanceof Error ? err.message : 'Не удалось сгенерировать материалы.');
    } finally {
      if (isSameDraftSession(reqDraftId, reqSession)) {
        setLoadingAction(null);
      }
    }
  };

  const handleGenerateAdvancedMaterial = async (type: AdvancedMaterialType) => {
    const reqDraftId = draft.id;
    const reqSession = draftSessionRef.current;
    setGeneratingAdvancedType(type);
    setAiError(null);
    try {
      const item = await generateAdvancedMaterial(draft, type);
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      updateDraft((prev) => ({
        ...prev,
        materials: {
          ...prev.materials,
          advancedMaterials: [item, ...(prev.materials.advancedMaterials ?? [])],
        },
      }));
      setToastMessage(`Инструмент «${item.title}» готов`);
    } catch (err) {
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      setAiError(
        err instanceof Error ? err.message : 'Не удалось сгенерировать дидактический инструмент.'
      );
    } finally {
      if (isSameDraftSession(reqDraftId, reqSession)) {
        setGeneratingAdvancedType(null);
      }
    }
  };

  const handleSendAdvancedToSlide = (item: AdvancedMaterialItem) => {
    const newSlide = buildSlideFromAdvancedMaterial(item);
    updateDraft((prev) => ({
      ...prev,
      presentation: {
        theme: prev.presentation?.theme ?? 'academic_amber',
        slides: [...(prev.presentation?.slides ?? []), newSlide],
      },
    }));
    setToastMessage(
      `Слайд «${item.title}» добавлен в презентацию (методичка — только в заметках спикера)`
    );
  };

  const handleEnrichFgos = async () => {
    const reqDraftId = draft.id;
    const reqSession = draftSessionRef.current;
    setLoadingAction('fgos');
    setAiError(null);
    try {
      const fgosExtras = await generateFgosSummary(draft);
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      updateDraft((prev) => normalizeLessonDraft({ ...prev, fgosExtras }));
      setToastMessage('Паспорт карты обогащён методическим заключением AI');
    } catch (err) {
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      setAiError(err instanceof Error ? err.message : 'Не удалось обогатить паспорт карты.');
    } finally {
      if (isSameDraftSession(reqDraftId, reqSession)) {
        setLoadingAction(null);
      }
    }
  };

  const handleRunAiAudit = async () => {
    const reqDraftId = draft.id;
    const reqSession = draftSessionRef.current;
    setLoadingAction('ai-audit');
    setAiError(null);
    try {
      const activeFindings = findingsLibrary.filter((f) =>
        draft.selectedFindingIds.includes(f.id)
      );
      const sourceHash = computeLessonAuditHash(draft);
      const audit = await runAiMethodologicalAudit(draft, sourceHash, activeFindings, {
        teacherProfile,
        classroomProfile: activeClassroomProfile,
      });
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      updateDraft((prev) => ({
        ...prev,
        aiAudit: audit,
      }));
      pushAuraNote(
        `Завершила содержательную экспертизу карты: ${audit.executiveSummary}`,
        6
      );
    } catch (err) {
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      setAiError(
        err instanceof Error ? err.message : 'Не удалось выполнить методическую экспертизу Ауры.'
      );
    } finally {
      if (isSameDraftSession(reqDraftId, reqSession)) {
        setLoadingAction(null);
      }
    }
  };

  const handleRunStageReview = async (target: ExpertReviewTarget) => {
    const reqDraftId = draft.id;
    const reqSession = draftSessionRef.current;
    setReviewingTarget(target);
    setAiError(null);
    try {
      const activeFindings = findingsLibrary.filter((f) =>
        draft.selectedFindingIds.includes(f.id)
      );
      const sourceHash = computeTargetHash(draft, target);
      const review = await runStageExpertReview(draft, target, sourceHash, activeFindings, {
        teacherProfile,
        classroomProfile: activeClassroomProfile,
      });
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      updateDraft((prev) => ({
        ...prev,
        expertReviews: {
          ...(prev.expertReviews ?? {}),
          [target]: review,
        },
      }));
      const spec = getExpertReviewTargetSpec(target);
      pushAuraNote(`${spec.title} завершена: ${review.summary}`, spec.step);
    } catch (err) {
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      setAiError(
        err instanceof Error ? err.message : 'Не удалось провести поэтапную экспертизу блока.'
      );
    } finally {
      if (isSameDraftSession(reqDraftId, reqSession)) {
        setReviewingTarget(null);
      }
    }
  };

  const handleAcceptReviewProposal = (
    target: ExpertReviewTarget,
    proposal: ExpertReviewProposal
  ) => {
    updateDraft((prev) => {
      let next: LessonDraft = prev;
      if (proposal.fieldKey === 'parameters.superObjective') {
        next = {
          ...prev,
          parameters: { ...prev.parameters, superObjective: proposal.value },
        };
      } else if (proposal.fieldKey === 'goals.mainGoal') {
        next = {
          ...prev,
          goals: { ...prev.goals, mainGoal: proposal.value },
        };
      } else if (proposal.fieldKey === 'concept.problemQuestion') {
        next = {
          ...prev,
          concept: { ...prev.concept, problemQuestion: proposal.value },
        };
      } else if (proposal.fieldKey === 'concept.bigIdea') {
        next = {
          ...prev,
          concept: { ...prev.concept, bigIdea: proposal.value },
        };
      } else if (proposal.fieldKey === 'materials.groupActivityDescription') {
        next = {
          ...prev,
          materials: { ...prev.materials, groupActivityDescription: proposal.value },
        };
      }
      const existing = next.expertReviews?.[target];
      if (!existing) return next;
      return {
        ...next,
        expertReviews: {
          ...(next.expertReviews ?? {}),
          [target]: {
            ...existing,
            sourceHash: computeTargetHash(next, target),
            teacherDecision: 'accepted',
          },
        },
      };
    });
    setToastMessage(`Рекомендация применена: «${proposal.label}»`);
  };

  const handleSetReviewDecision = (
    target: ExpertReviewTarget,
    decision: 'accepted' | 'keep_own'
  ) => {
    updateDraft((prev) => {
      const existing = prev.expertReviews?.[target];
      if (!existing) return prev;
      return {
        ...prev,
        expertReviews: {
          ...(prev.expertReviews ?? {}),
          [target]: {
            ...existing,
            sourceHash: computeTargetHash(prev, target),
            teacherDecision: decision,
          },
        },
      };
    });
    setToastMessage(
      decision === 'accepted'
        ? 'Решение педагога зафиксировано: замечания согласованы'
        : 'Сохранена авторская формулировка педагога — Аура учтёт её далее'
    );
  };

  const handleGeneratePresentation = async () => {
    const reqDraftId = draft.id;
    const reqSession = draftSessionRef.current;
    setLoadingAction('presentation');
    setAiError(null);
    try {
      const presentation = await generatePresentation(draft);
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      updateDraft((prev) => {
        const nextDraft = normalizeLessonDraft({ ...prev, presentation });
        return {
          ...nextDraft,
          syncMeta: {
            ...(nextDraft.syncMeta ?? {}),
            presentationSourceHash: computeStagesHash(nextDraft),
          },
        };
      });
      pushAuraNote(
        `Презентация готова (${(presentation?.slides ?? []).length} слайдов): титульный слайд, проблемный вопрос, содержание, практикум и рефлексия. Вы можете отредактировать любой слайд, сменить тему оформления, запустить показ или выгрузить в PowerPoint (.pptx).`,
        5
      );
    } catch (err) {
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      setAiError(
        err instanceof Error ? err.message : 'Не удалось сгенерировать презентацию с AI.'
      );
    } finally {
      if (isSameDraftSession(reqDraftId, reqSession)) {
        setLoadingAction(null);
      }
    }
  };

  const handleOpenPresentationEditor = () => {
    setStep5InitialTab('presentation');
    setValidationErrors([]);
    setAiError(null);
    setCurrentStep(5);
    setActiveExpertMode(getDefaultExpertModeForStep(5));
    if (5 > maxReachedStep) {
      setMaxReachedStep(5);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleResetAiUsage = () => {
    setDraft((prev) => ({
      ...prev,
      aiUsage: createEmptyAiUsage(),
    }));
    setToastMessage('Счётчик токенов по текущему уроку сброшен');
  };

  const handleSendChat = async (text: string) => {
    const reqDraftId = draft.id;
    const reqSession = draftSessionRef.current;
    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: new Date().toISOString(),
      stepContext: currentStep,
      coDesignPhase: currentCoDesignPhase,
    };
    const nextHistory = [...chatMessages, userMsg];
    setChatMessages(nextHistory);
    setChatLoading(true);
    setChatError(null);

    try {
      const activeFindings = findingsLibrary.filter((f) =>
        draft.selectedFindingIds.includes(f.id)
      );
      const res = await sendAuraChatMessage(
        text,
        nextHistory,
        draft,
        currentStep,
        activeFindings,
        activeExpertMode,
        {
          coDesignPhase: currentCoDesignPhase,
          teacherProfile,
          classroomProfile: activeClassroomProfile,
        }
      );
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      setCurrentCoDesignPhase(res.nextPhase);
      setChatMessages((prev) => [
        ...prev,
        {
          id: `aura-${Date.now()}`,
          role: 'assistant',
          content: res.reply,
          timestamp: new Date().toISOString(),
          stepContext: currentStep,
          expertMode: activeExpertMode,
          coDesignPhase: res.nextPhase,
          alternatives: res.alternatives,
          patchProposal: res.patchProposal,
        },
      ]);
    } catch (err) {
      if (!isSameDraftSession(reqDraftId, reqSession)) return;
      setChatError(err instanceof Error ? err.message : 'Не удалось получить ответ от Ауры.');
    } finally {
      if (isSameDraftSession(reqDraftId, reqSession)) {
        setChatLoading(false);
      }
    }
  };

  // Library & Draft Management
  const handleSaveToLibrary = () => {
    const snapshot: LessonDraft = synchronizeDerivedFields({
      ...draft,
      updatedAt: new Date().toISOString(),
    });
    setSavedLibrary((prev) => {
      const exists = prev.some((item) => item.id === snapshot.id);
      return exists
        ? prev.map((item) => (item.id === snapshot.id ? snapshot : item))
        : [snapshot, ...prev];
    });
    void saveLessonToIdb(snapshot).catch(() => {});
    setToastMessage('Технологическая карта сохранена в библиотеку');
  };

  const resetInFlightUiOnDraftSwitch = () => {
    draftSessionRef.current += 1;
    setLoadingAction(null);
    setImprovingStageId(null);
    setGeneratingAdvancedType(null);
    setReviewingTarget(null);
    setChatLoading(false);
    setValidationErrors([]);
    setAiError(null);
    setChatError(null);
    setTechRecommendation(null);
  };

  const handleLoadDemo = () => {
    resetInFlightUiOnDraftSwitch();
    const demo = synchronizeDerivedFields(createDemoLessonDraft());
    setDraft(demo);
    setMaxReachedStep(6);
    setCurrentCoDesignPhase(demo.coDesignSession?.currentPhase ?? 'diagnose');
    setToastMessage('Загружен готовый пример урока: История, 8 класс');
    pushAuraNote(
      'Загрузила готовый пример карты урока по Истории (8 класс, «Эпоха преобразований Петра I»). Вы можете свободно переключаться между всеми 6 шагами, проверять Паспорт качества и выгружать 5 раздельных комплектов документов.',
      currentStep
    );
  };

  const handleResetNew = () => {
    resetInFlightUiOnDraftSwitch();
    const empty = createEmptyDraft();
    setDraft(empty);
    setCurrentStep(1);
    setMaxReachedStep(1);
    setCurrentCoDesignPhase('diagnose');
    setChatMessages([INITIAL_AURA_MESSAGE]);
    setToastMessage('Создан новый чистый проект карты');
  };

  const handleLoadFromLibrary = async (item: LessonDraft) => {
    resetInFlightUiOnDraftSwitch();
    const safeItem = synchronizeDerivedFields(normalizeLessonDraft(item));
    setDraft(safeItem);
    setMaxReachedStep(6);
    setCurrentStep(1);
    setCurrentCoDesignPhase(safeItem.coDesignSession?.currentPhase ?? 'diagnose');
    try {
      const savedChat = await loadLessonChatFromIdb(safeItem.id);
      setChatMessages(savedChat.length > 0 ? savedChat : [INITIAL_AURA_MESSAGE]);
    } catch {
      setChatMessages([INITIAL_AURA_MESSAGE]);
    }
    setToastMessage(`Открыта карта «${safeItem.parameters.topic || safeItem.subject || 'Без темы'}»`);
  };

  const handleDeleteFromLibrary = (id: string) => {
    setSavedLibrary((prev) => prev.filter((item) => item.id !== id));
    void deleteLessonFromIdb(id).catch(() => {});
  };

  const isNextReady = currentStep === 6 ? true : validateStep(currentStep, draft).isValid;

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F8F9FB] text-slate-900">
      {/* Main Left Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean 3-Zone Top Bar */}
        <header className="no-print bg-white border-b border-slate-200/70 px-4 sm:px-8 py-3">
          <div className="max-w-5xl mx-auto flex items-center justify-between gap-4 sm:gap-6">
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                goToStep(1);
              }}
              className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 flex items-center gap-2"
            >
              <span className="w-2.5 h-2.5 rounded-sm bg-amber-400 inline-block" aria-hidden="true" />
              Техкарта AI
            </a>

            <div className="hidden md:flex items-center gap-5 text-xs sm:text-sm font-medium text-slate-600">
              <button
                type="button"
                onClick={handleLoadDemo}
                className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Пример урока
              </button>
              <button
                type="button"
                onClick={() => setIsLibraryOpen(true)}
                className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
              >
                Библиотека ({savedLibrary.length})
              </button>
              <button
                type="button"
                onClick={handleSaveToLibrary}
                className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Сохранить черновик
              </button>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="open-workspace-modal-btn"
                onClick={() => setIsWorkspaceOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors whitespace-nowrap cursor-pointer"
              >
                <UserCheck className="w-3.5 h-3.5 text-amber-600" />
                Профиль и база
                {candidateObservationsCount > 0 && (
                  <span
                    title="Есть новые наблюдения-кандидаты для памяти Ауры"
                    className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-white text-[10px] font-bold tabular-nums"
                  >
                    {candidateObservationsCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setIsAuraOpen((v) => !v)}
                className="lg:hidden px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
              >
                {isAuraOpen ? 'Скрыть Ауру' : 'Открыть Ауру'}
              </button>
              <button
                type="button"
                onClick={() => setIsLibraryOpen(true)}
                className="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Мои карты
              </button>
            </div>
          </div>
        </header>

        {/* Horizontal 6-Step Progress Bar */}
        <StepIndicator
          currentStep={currentStep}
          maxReachedStep={maxReachedStep}
          onSelectStep={goToStep}
        />

        {/* Workspace Content Container */}
        <main className="flex-1 px-4 sm:px-8 py-6 sm:py-8 pb-24">
          <div className="max-w-5xl mx-auto space-y-6">
            {/* Step Heading & Primary Navigation Row */}
            <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-slate-200/70">
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
                {currentStepMeta.fullTitle}
              </h1>

              <div className="flex items-center gap-2.5 shrink-0">
                {currentStep > 1 && (
                  <button
                    type="button"
                    onClick={handlePrevStep}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    Назад
                  </button>
                )}

                {currentStep < 6 ? (
                  <button
                    key="step-next-btn"
                    type="button"
                    onClick={handleNextStep}
                    className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${
                      isNextReady
                        ? 'bg-slate-900 hover:bg-slate-800 text-white shadow-sm'
                        : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                    }`}
                  >
                    {currentStepMeta.nextLabel}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    key="step-save-btn"
                    type="button"
                    onClick={handleSaveToLibrary}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Save className="w-4 h-4" />
                    Сохранить карту
                  </button>
                )}
              </div>
            </div>

            {/* Inline Validation Alert */}
            {validationErrors.length > 0 && (
              <div
                role="alert"
                className="no-print rounded-xl bg-amber-50 border border-amber-300 px-4 py-3 text-sm text-amber-950 flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                <div>
                  <p className="font-semibold">Перед переходом заполните обязательные поля:</p>
                  <ul className="list-disc pl-4 mt-1 text-xs space-y-0.5">
                    {validationErrors.map((err) => (
                      <li key={err}>{err}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {/* PII Privacy Redaction Banner */}
            {piiNotice && (
              <div
                role="status"
                data-testid="pii-notice-banner"
                className="no-print rounded-xl bg-sky-50 border border-sky-200 px-4 py-2.5 text-xs sm:text-sm text-sky-900 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-sky-600 shrink-0" />
                  <span>{piiNotice}</span>
                </div>
                <button
                  type="button"
                  aria-label="Скрыть уведомление о защите данных"
                  onClick={() => setPiiNotice(null)}
                  className="p-1 rounded-lg text-sky-600 hover:text-sky-900 hover:bg-sky-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Storage Quota / Persistence Warning Banner */}
            {storageWarning && (
              <div
                role="alert"
                data-testid="storage-warning-banner"
                className="no-print rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs sm:text-sm text-rose-900 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-start gap-2 flex-1 min-w-0">
                  <AlertTriangle className="w-4 h-4 text-rose-600 mt-0.5 shrink-0" />
                  <span>{storageWarning}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const filename = exportDraftAsJsonBackup(draft);
                      setToastMessage(`Резервная копия ${filename} сохранена`);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-rose-300 hover:bg-rose-100 text-xs font-bold text-rose-900 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Скачать копию (JSON)
                  </button>
                  <button
                    type="button"
                    aria-label="Скрыть предупреждение"
                    onClick={() => setStorageWarning(null)}
                    className="p-1 rounded-lg text-rose-500 hover:text-rose-800 hover:bg-rose-100 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Toast Status */}
            {toastMessage && (
              <div
                role="status"
                className="no-print rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs sm:text-sm text-emerald-900 flex items-center gap-2"
              >
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{toastMessage}</span>
              </div>
            )}

            {/* Active Step Body */}
            {currentStep === 1 && (
              <Step1SubjectAgent
                subject={draft.subject}
                agent={draft.agent}
                primaryTechnologyId={draft.primaryTechnologyId}
                technologies={draft.technologies}
                techRecommendation={techRecommendation}
                isRecommendingTech={loadingAction === 'recommend-tech'}
                onSelectSubject={(subject) => updateDraft((prev) => ({ ...prev, subject }))}
                onChangeAgent={(agent) => updateDraft((prev) => ({ ...prev, agent }))}
                onSelectPrimaryTechnology={(primaryTechnologyId) =>
                  updateDraft((prev) => ({ ...prev, primaryTechnologyId }))
                }
                onToggleTechnology={handleToggleTechnology}
                onRecommendTechnologies={handleRecommendTechnologies}
                onApplyTechRecommendation={handleApplyTechRecommendation}
              />
            )}

            {currentStep === 2 && (
              <Step2Parameters
                parameters={draft.parameters}
                subject={draft.subject}
                classroomProfiles={classroomProfiles}
                selectedClassroomProfileId={draft.classroomProfileId}
                isGeneratingSuperObjective={loadingAction === 'super-objective'}
                isCheckingNormative={loadingAction === 'normative'}
                isGeneratingContentScope={loadingAction === 'content-scope'}
                aiError={aiError}
                review={draft.expertReviews?.parameters ?? null}
                isReviewStale={isExpertReviewStale(draft, 'parameters')}
                isReviewing={reviewingTarget === 'parameters'}
                onChange={(parameters) => updateDraft((prev) => ({ ...prev, parameters }))}
                onSelectClassroomProfile={(profileId) =>
                  updateDraft((prev) => ({ ...prev, classroomProfileId: profileId }))
                }
                onGenerateSuperObjective={handleGenerateSuperObjective}
                onCheckNormative={handleCheckNormative}
                onGenerateContentScope={handleGenerateContentScope}
                onRunReview={() => handleRunStageReview('parameters')}
                onAcceptReviewProposal={(p) => handleAcceptReviewProposal('parameters', p)}
                onSetReviewDecision={(d) => handleSetReviewDecision('parameters', d)}
              />
            )}

            {currentStep === 3 && (
              <Step3Goals
                draft={draft}
                concept={draft.concept}
                goals={draft.goals}
                isGenerating={loadingAction === 'goals'}
                isGeneratingBackwardDesign={loadingAction === 'backward-design'}
                aiError={aiError}
                review={draft.expertReviews?.goals ?? null}
                isReviewStale={isExpertReviewStale(draft, 'goals')}
                isReviewing={reviewingTarget === 'goals'}
                onChangeConcept={(concept) => updateDraft((prev) => ({ ...prev, concept }))}
                onChange={(goals) =>
                  updateDraft((prev) => ({ ...prev, goals, learningOutcomes: [] }))
                }
                onToggleOutcomePriority={handleToggleOutcomePriority}
                onChangeBackwardDesign={handleChangeBackwardDesign}
                onToggleLock={handleToggleLock}
                onGenerateGoals={handleGenerateGoals}
                onGenerateBackwardDesign={handleGenerateBackwardDesign}
                onRunReview={() => handleRunStageReview('goals')}
                onAcceptReviewProposal={(p) => handleAcceptReviewProposal('goals', p)}
                onSetReviewDecision={(d) => handleSetReviewDecision('goals', d)}
              />
            )}

            {currentStep === 4 && (
              <Step4ContentPlan
                draft={draft}
                primaryTechnologyId={draft.primaryTechnologyId}
                selectedTechnologies={draft.technologies}
                targetDuration={draft.parameters.durationMinutes}
                subjectContent={draft.subjectContent}
                findingsLibrary={findingsLibrary}
                selectedFindingIds={draft.selectedFindingIds}
                methods={draft.methods}
                stages={draft.stages}
                isGenerating={loadingAction === 'content'}
                isGeneratingSubjectContent={loadingAction === 'subject-content'}
                isVerifyingClaims={loadingAction === 'verify-claims'}
                improvingStageId={improvingStageId}
                reviewingTarget={reviewingTarget}
                aiError={aiError}
                onChangeSubjectContent={(subjectContent) =>
                  updateDraft((prev) => ({ ...prev, subjectContent }))
                }
                onChangeClassOrganization={handleChangeClassOrganization}
                onUpsertActivity={handleUpsertActivity}
                onDeleteActivity={handleDeleteActivity}
                onUpsertAdaptiveBranch={handleUpsertAdaptiveBranch}
                onDeleteAdaptiveBranch={handleDeleteAdaptiveBranch}
                onToggleLock={handleToggleLock}
                onToggleFinding={handleToggleFinding}
                onAddCustomFinding={handleAddCustomFinding}
                onDeleteCustomFinding={handleDeleteCustomFinding}
                onChangeMethods={(methods) => updateDraft((prev) => ({ ...prev, methods }))}
                onChangeStages={(stages) => updateDraft((prev) => ({ ...prev, stages }))}
                onGenerateSubjectContent={handleGenerateSubjectContent}
                onVerifyClaims={handleVerifyClaims}
                onGenerateContent={handleGenerateContent}
                onImproveStage={handleImproveStage}
                onRunStageReview={handleRunStageReview}
                onAcceptReviewProposal={handleAcceptReviewProposal}
                onSetReviewDecision={handleSetReviewDecision}
              />
            )}

            {currentStep === 5 && (
              <Step5Materials
                draft={draft}
                materials={draft.materials}
                presentation={draft.presentation ?? { theme: 'academic_amber', slides: [] }}
                inclusiveClass={draft.parameters.inclusiveClass}
                initialTab={step5InitialTab}
                isGenerating={loadingAction === 'materials'}
                isGeneratingPresentation={loadingAction === 'presentation'}
                isGeneratingRehearsal={loadingAction === 'rehearsal'}
                generatingAdvancedType={generatingAdvancedType}
                reviewingTarget={reviewingTarget}
                aiError={aiError}
                onChange={(materials) => updateDraft((prev) => ({ ...prev, materials }))}
                onChangePresentation={(presentation) =>
                  updateDraft((prev) => ({ ...prev, presentation }))
                }
                onGenerateMaterials={handleGenerateMaterials}
                onGeneratePresentation={handleGeneratePresentation}
                onGenerateRehearsal={handleGenerateRehearsal}
                onGenerateAdvancedMaterial={handleGenerateAdvancedMaterial}
                onSendAdvancedToSlide={handleSendAdvancedToSlide}
                onRunStageReview={handleRunStageReview}
                onAcceptReviewProposal={handleAcceptReviewProposal}
                onSetReviewDecision={handleSetReviewDecision}
              />
            )}

            {currentStep === 6 && (
              <Step6LessonMap
                draft={draft}
                isEnriching={loadingAction === 'fgos'}
                isRunningAiAudit={loadingAction === 'ai-audit'}
                aiError={aiError}
                onChangeExtras={(fgosExtras) => updateDraft((prev) => ({ ...prev, fgosExtras }))}
                onAddAuthorOverride={handleAddAuthorOverride}
                onImportPeerReviewAnnotations={handleImportPeerReviewAnnotations}
                onUpdatePeerAnnotationStatus={handleUpdatePeerAnnotationStatus}
                onSavePostReflection={handleSavePostReflection}
                onEnrichFgos={handleEnrichFgos}
                onRunAiAudit={handleRunAiAudit}
                onOpenPresentationEditor={handleOpenPresentationEditor}
                onJumpToStep={goToStep}
              />
            )}

            {/* Inline Bottom Utility Dock (non-overlapping on all screen sizes) */}
            <div className="no-print pt-4 flex items-center justify-between gap-4 border-t border-slate-200/70">
              <p className="text-xs text-slate-400">
                Автосохранение черновика и снимков версий включено (IndexedDB)
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSaveToLibrary}
                  aria-label="Сохранить текущую карту в библиотеку"
                  title="Сохранить карту в библиотеку"
                  className="w-9 h-9 rounded-full bg-slate-800 text-white shadow-sm hover:bg-slate-700 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleLoadDemo}
                  aria-label="Загрузить готовый пример урока"
                  title="Загрузить пример урока (История, 8 класс)"
                  className="w-9 h-9 rounded-full bg-amber-500 text-white shadow-sm hover:bg-amber-600 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsLibraryOpen(true)}
                  aria-label="Открыть библиотеку сохранённых карт"
                  title="Библиотека сохранённых карт"
                  className="w-9 h-9 rounded-full bg-indigo-600 text-white shadow-sm hover:bg-indigo-700 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <BookMarked className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleResetNew}
                  aria-label="Сбросить и начать новую карту"
                  title="Начать новую карту с нуля"
                  className="w-9 h-9 rounded-full bg-rose-600 text-white shadow-sm hover:bg-rose-700 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </main>
      </div>

      {/* Right Persistent Cognitive Partner Sidebar (Аура) */}
      <AuraSidebar
        draft={draft}
        currentStep={currentStep}
        activeExpertMode={activeExpertMode}
        onSelectExpertMode={setActiveExpertMode}
        currentCoDesignPhase={currentCoDesignPhase}
        onSelectCoDesignPhase={setCurrentCoDesignPhase}
        messages={chatMessages}
        isLoading={chatLoading}
        error={chatError}
        isOpen={isAuraOpen}
        onToggleOpen={() => setIsAuraOpen((v) => !v)}
        onSendMessage={handleSendChat}
        onApplyPatchProposal={handleApplyPatchProposal}
        onRollbackLastSnapshot={handleRollbackLastSnapshot}
        onResetUsage={handleResetAiUsage}
      />

      {/* Saved Drafts & Demo Library Modal */}
      <LibraryModal
        isOpen={isLibraryOpen}
        savedDrafts={savedLibrary}
        currentDraftId={draft.id}
        onClose={() => setIsLibraryOpen(false)}
        onSaveCurrent={handleSaveToLibrary}
        onLoadDraft={handleLoadFromLibrary}
        onDeleteDraft={handleDeleteFromLibrary}
        onLoadDemo={handleLoadDemo}
        onResetNew={handleResetNew}
      />

      {/* Teacher Profile, Aura Memory, Classrooms, Cycles & IndexedDB Storage Modal */}
      <TeacherWorkspaceModal
        isOpen={isWorkspaceOpen}
        onClose={() => setIsWorkspaceOpen(false)}
        teacherProfile={teacherProfile}
        classroomProfiles={classroomProfiles}
        lessonCycles={lessonCycles}
        postReflections={postReflections}
        currentDraft={draft}
        savedLessonsCount={savedLibrary.length}
        onUpdateTeacherProfile={setTeacherProfile}
        onUpdateClassroomProfiles={setClassroomProfiles}
        onUpdateLessonCycles={setLessonCycles}
        onExportBackup={handleExportWorkspaceBackup}
        onImportBackup={handleImportWorkspaceBackup}
        onCreateSnapshot={handleCreateSnapshot}
        onRollbackSnapshot={handleRollbackSnapshot}
      />
    </div>
  );
}
