import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  GitBranch,
  Layers,
  Loader2,
  Lock,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
  Users,
  Wand2,
} from 'lucide-react';
import { PEDAGOGICAL_TECHNOLOGIES } from '../data/catalogs';
import {
  getPrimaryTechnologyById,
  STAGE_IMPROVEMENT_PRESETS,
} from '../data/pedagogicalModels';
import { computeHonestTimingReport } from '../domain/lessonGraph';
import { isFieldLocked } from '../domain/lessonPatchEngine';
import type {
  AdaptiveBranch,
  ClassOrganizationModel,
  ExpertReview,
  ExpertReviewProposal,
  ExpertReviewTarget,
  LearningActivity,
  LessonDraft,
  LessonMethod,
  LessonStage,
  PedagogicalFinding,
  PrimaryTechnologyId,
  SubjectContent,
} from '../types/lesson';
import { getDurationStatus, isExpertReviewStale } from '../utils/lessonLogic';
import {
  buildCanonicalStagesForTechnology,
  evaluateStructureCompliance,
} from '../utils/pedagogicalAudit';
import { PersonalFindingsPanel } from './PersonalFindingsPanel';
import { StageExpertReviewPanel } from './StageExpertReviewPanel';

function isSafeHttpUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const ACTIVITY_KIND_LABELS: Record<LearningActivity['kind'], string> = {
  organization: 'Организация',
  instruction: 'Объяснение',
  diagnostic: 'Диагностика',
  source_study: 'Работа с источником',
  discussion: 'Дискуссия',
  practice: 'Практикум',
  feedback: 'Обратная связь',
  reflection: 'Рефлексия',
  reserve: 'Резерв',
};

interface Step4ContentPlanProps {
  draft: LessonDraft;
  primaryTechnologyId: PrimaryTechnologyId;
  selectedTechnologies: string[];
  targetDuration: number;
  subjectContent: SubjectContent;
  findingsLibrary: PedagogicalFinding[];
  selectedFindingIds: string[];
  methods: LessonMethod[];
  stages: LessonStage[];
  isGenerating: boolean;
  isGeneratingSubjectContent: boolean;
  isVerifyingClaims?: boolean;
  improvingStageId: string | null;
  reviewingTarget: ExpertReviewTarget | null;
  aiError: string | null;
  onChangeSubjectContent: (next: SubjectContent) => void;
  onChangeClassOrganization?: (next: ClassOrganizationModel) => void;
  onUpsertActivity?: (activity: LearningActivity) => void;
  onDeleteActivity?: (activityId: string) => void;
  onUpsertAdaptiveBranch?: (branch: AdaptiveBranch) => void;
  onDeleteAdaptiveBranch?: (branchId: string) => void;
  onToggleLock?: (fieldPath: string) => void;
  onToggleFinding: (findingId: string) => void;
  onAddCustomFinding: (finding: Omit<PedagogicalFinding, 'id' | 'isCustom'>) => void;
  onDeleteCustomFinding: (findingId: string) => void;
  onChangeMethods: (methods: LessonMethod[]) => void;
  onChangeStages: (stages: LessonStage[]) => void;
  onGenerateSubjectContent: () => void;
  onVerifyClaims?: () => void;
  onGenerateContent: () => void;
  onImproveStage: (stage: LessonStage, instruction: string) => Promise<void>;
  onRunStageReview: (target: ExpertReviewTarget) => void;
  onAcceptReviewProposal: (target: ExpertReviewTarget, proposal: ExpertReviewProposal) => void;
  onSetReviewDecision: (target: ExpertReviewTarget, decision: 'accepted' | 'keep_own') => void;
}

function linesToArray(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

export function Step4ContentPlan({
  draft,
  primaryTechnologyId,
  selectedTechnologies,
  targetDuration,
  subjectContent,
  findingsLibrary,
  selectedFindingIds,
  methods,
  stages,
  isGenerating,
  isGeneratingSubjectContent,
  isVerifyingClaims = false,
  improvingStageId,
  reviewingTarget,
  aiError,
  onChangeSubjectContent,
  onChangeClassOrganization,
  onUpsertActivity,
  onDeleteActivity,
  onUpsertAdaptiveBranch,
  onDeleteAdaptiveBranch,
  onToggleLock,
  onToggleFinding,
  onAddCustomFinding,
  onDeleteCustomFinding,
  onChangeMethods,
  onChangeStages,
  onGenerateSubjectContent,
  onVerifyClaims,
  onGenerateContent,
  onImproveStage,
  onRunStageReview,
  onAcceptReviewProposal,
  onSetReviewDecision,
}: Step4ContentPlanProps) {
  const getReview = (t: ExpertReviewTarget): ExpertReview | null =>
    draft.expertReviews?.[t] ?? null;
  const [newMethodName, setNewMethodName] = useState('');
  const [newMethodDesc, setNewMethodDesc] = useState('');
  const [openImproveStageId, setOpenImproveStageId] = useState<string | null>(null);
  const [customImprovePrompt, setCustomImprovePrompt] = useState('');

  const primaryModel = getPrimaryTechnologyById(primaryTechnologyId);
  const durationInfo = getDurationStatus(stages, targetDuration);
  const compliance = evaluateStructureCompliance(primaryTechnologyId, stages);
  const honestTiming = useMemo(() => computeHonestTimingReport(draft), [draft]);
  const stagesLocked = isFieldLocked(draft, 'stages');

  const classOrg: ClassOrganizationModel = draft.classOrganization ?? {
    primaryWorkForm: 'Смешанная (фронтальная + малые группы)',
    groupCount: 4,
    roles: ['Координатор', 'Аналитик источников', 'Спикер', 'Критик'],
    notes: '',
  };
  const activities = draft.learningActivities ?? [];
  const branches = draft.adaptiveBranches ?? [];
  const evidenceRecords = subjectContent.evidenceRecords ?? [];

  const techNames = selectedTechnologies
    .map((id) => PEDAGOGICAL_TECHNOLOGIES.find((t) => t.id === id)?.shortName ?? id)
    .join(' · ');

  const toggleMethod = (id: string) => {
    onChangeMethods(
      methods.map((m) => (m.id === id ? { ...m, selected: !m.selected } : m))
    );
  };

  const addCustomMethod = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMethodName.trim()) return;
    const firstTechId = selectedTechnologies[0] ?? 'custom';
    const firstTechName =
      PEDAGOGICAL_TECHNOLOGIES.find((t) => t.id === firstTechId)?.name ?? 'Авторский приём';
    onChangeMethods([
      ...methods,
      {
        id: `custom-m-${Date.now()}`,
        name: newMethodName.trim(),
        technologyId: firstTechId,
        technologyName: firstTechName,
        stageHint: 'Этап урока',
        description: newMethodDesc.trim() || 'Авторский методический приём учителя.',
        selected: true,
      },
    ]);
    setNewMethodName('');
    setNewMethodDesc('');
  };

  const updateStage = (id: string, patch: Partial<LessonStage>) => {
    onChangeStages(stages.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const applyCanonicalSkeleton = () => {
    const scaffold = buildCanonicalStagesForTechnology(primaryTechnologyId, targetDuration);
    onChangeStages(scaffold);
  };

  const addStage = () => {
    const remaining = Math.max(3, targetDuration - durationInfo.total);
    onChangeStages([
      ...stages,
      {
        id: `stage-${Date.now()}`,
        title: `${stages.length + 1}. Новый этап урока`,
        stageGoal: '',
        durationMinutes: remaining,
        methodUsed: methods.find((m) => m.selected)?.name ?? 'Беседа / практикум',
        workForm: 'Фронтальная',
        teacherActivity: '',
        studentActivity: '',
        uudFormed: '',
        expectedOutcome: '',
      },
    ]);
  };

  const removeStage = (id: string) => {
    onChangeStages(stages.filter((s) => s.id !== id));
  };

  const moveStage = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= stages.length) return;
    const copy = [...stages];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    onChangeStages(copy);
  };

  const handleTriggerImprove = async (stage: LessonStage, instruction: string) => {
    if (!instruction.trim()) return;
    await onImproveStage(stage, instruction.trim());
    setCustomImprovePrompt('');
  };

  return (
    <div className="space-y-6">
      {/* AI Generation Banner */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Предметное ядро, педагогические находки и ход урока
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Ведущая модель:{' '}
            <span className="font-semibold text-slate-800">{primaryModel.shortName}</span>
            {techNames ? (
              <>
                {' '}
                · Доп.: <span className="font-medium text-slate-700">{techNames}</span>
              </>
            ) : null}
          </p>
        </div>
        <button
          type="button"
          disabled={isGenerating}
          onClick={onGenerateContent}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-semibold text-sm shadow-sm disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          {isGenerating ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Sparkles className="w-4 h-4" />
          )}
          {isGenerating ? 'Проектируем план...' : 'Сгенерировать план по технологии с AI'}
        </button>
      </div>

      {aiError && (
        <div role="alert" className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-800">
          {aiError}
        </div>
      )}

      {/* Part 1: Dedicated Subject Content Core */}
      <section
        aria-labelledby="subject-core-heading"
        className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-6 sm:p-7 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 mt-0.5">
              <BookOpen className="w-4 h-4" />
            </span>
            <div>
              <h3 id="subject-core-heading" className="text-base font-bold text-slate-900">
                1. Предметное ядро урока (факты, термины, план содержания)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Академическая основа урока: ключевые понятия, личности, даты/законы и план нового материала. Аура вплетёт их в этапы и глоссарий.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isGeneratingSubjectContent}
            onClick={onGenerateSubjectContent}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-xs font-bold disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
          >
            {isGeneratingSubjectContent ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            {isGeneratingSubjectContent ? 'Формируем ядро...' : 'Сгенерировать ядро с AI'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="sc-concepts" className="block text-xs font-bold text-slate-700 mb-1">
              Ключевые понятия и термины (по одному в строке)
            </label>
            <textarea
              id="sc-concepts"
              rows={4}
              value={subjectContent.keyConcepts.join('\n')}
              onChange={(e) =>
                onChangeSubjectContent({
                  ...subjectContent,
                  keyConcepts: linesToArray(e.target.value),
                })
              }
              placeholder="Абсолютизм&#10;Коллегии&#10;Меркантилизм..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs sm:text-sm text-slate-800 leading-relaxed focus:border-amber-400 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="sc-outline" className="block text-xs font-bold text-slate-700 mb-1">
              План изучения нового материала (пункты содержания)
            </label>
            <textarea
              id="sc-outline"
              rows={4}
              value={subjectContent.lessonPlanOutline.join('\n')}
              onChange={(e) =>
                onChangeSubjectContent({
                  ...subjectContent,
                  lessonPlanOutline: linesToArray(e.target.value),
                })
              }
              placeholder="1. Предпосылки...&#10;2. Основные процессы...&#10;3. Итоги и значение..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs sm:text-sm text-slate-800 leading-relaxed focus:border-amber-400 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="sc-personalities" className="block text-xs font-bold text-slate-700 mb-1">
              Ключевые личности / учёные / авторы
            </label>
            <textarea
              id="sc-personalities"
              rows={3}
              value={subjectContent.keyPersonalities.join('\n')}
              onChange={(e) =>
                onChangeSubjectContent({
                  ...subjectContent,
                  keyPersonalities: linesToArray(e.target.value),
                })
              }
              placeholder="Исторические деятели, учёные или авторы законов..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs sm:text-sm text-slate-800 leading-relaxed focus:border-amber-400 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="sc-dates" className="block text-xs font-bold text-slate-700 mb-1">
              Ключевые даты / формулы / вехи
            </label>
            <textarea
              id="sc-dates"
              rows={3}
              value={subjectContent.keyDates.join('\n')}
              onChange={(e) =>
                onChangeSubjectContent({
                  ...subjectContent,
                  keyDates: linesToArray(e.target.value),
                })
              }
              placeholder="Даты событий, формулы, закономерности..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs sm:text-sm text-slate-800 leading-relaxed focus:border-amber-400 focus:outline-none"
            />
          </div>
        </div>

        {subjectContent.validatorNotes.length > 0 && (
          <div className="rounded-xl bg-amber-50/60 border border-amber-200/80 px-4 py-3 space-y-1">
            <div className="text-xs font-bold text-amber-900">
              Заметки методического валидатора
            </div>
            <ul className="list-disc pl-4 text-xs text-slate-700 space-y-0.5">
              {subjectContent.validatorNotes.map((note, idx) => (
                <li key={`vn-${idx}`}>{note}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Fragment-level Claim Verification Register (Clarification #4) */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/45 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                Реестр доказательств фактов и дат ({evidenceRecords.length})
              </h4>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Статус «Подтверждено» присваивается только после сопоставления утверждения с конкретным фрагментом источника (одна ссылка без отрывка не засчитывается).
              </p>
            </div>
            {onVerifyClaims && (
              <button
                type="button"
                disabled={
                  isVerifyingClaims ||
                  (subjectContent.keyConcepts.length === 0 &&
                    subjectContent.keyDates.length === 0 &&
                    subjectContent.lessonPlanOutline.length === 0)
                }
                onClick={onVerifyClaims}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer shrink-0"
              >
                {isVerifyingClaims ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5" />
                )}
                Верифицировать факты по фрагментам
              </button>
            )}
          </div>

          {evidenceRecords.length > 0 && (
            <div className="space-y-2">
              {evidenceRecords.map((rec) => {
                const isVerified =
                  rec.verificationStatus === 'supported' &&
                  rec.matchedFragmentVerified &&
                  rec.sourceExcerpt.trim().length >= 12;
                const isContradicted = rec.verificationStatus === 'contradicted';
                return (
                  <div
                    key={rec.id}
                    className={`rounded-lg border p-3 text-xs space-y-1 ${
                      isContradicted
                        ? 'border-rose-300 bg-rose-50/50'
                        : isVerified
                        ? 'border-emerald-200 bg-emerald-50/35'
                        : 'border-amber-200 bg-amber-50/40'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">{rec.claim}</span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold ${
                          isContradicted
                            ? 'bg-rose-100 text-rose-800'
                            : isVerified
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {isVerified ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : (
                          <AlertTriangle className="w-3 h-3" />
                        )}
                        {isContradicted
                          ? 'Противоречие источнику'
                          : isVerified
                          ? 'Фрагмент подтверждён'
                          : 'Требует сверки фрагмента'}
                      </span>
                    </div>
                    {rec.sourceExcerpt && (
                      <p className="text-[11px] text-slate-700 bg-white/80 rounded px-2.5 py-1.5 border border-slate-200/70">
                        «{rec.sourceExcerpt}»
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      <span>Источник: {rec.sourceAttribution}</span>
                      {isSafeHttpUrl(rec.url) && (
                        <a
                          href={rec.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 text-sky-700 hover:underline"
                        >
                          <ExternalLink className="w-3 h-3" />
                          Открыть
                        </a>
                      )}
                      {rec.pageOrSection && <span>· {rec.pageOrSection}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="pt-2">
          <StageExpertReviewPanel
            target="subjectContent"
            review={getReview('subjectContent')}
            isStale={isExpertReviewStale(draft, 'subjectContent')}
            isLoading={reviewingTarget === 'subjectContent'}
            disabled={
              subjectContent.keyConcepts.length === 0 &&
              subjectContent.lessonPlanOutline.length === 0
            }
            disabledHint="Заполните ключевые понятия или план содержания (вручную или с AI), чтобы запустить предметную экспертизу."
            onRunReview={() => onRunStageReview('subjectContent')}
            onAcceptProposal={(p) => onAcceptReviewProposal('subjectContent', p)}
            onSetDecision={(d) => onSetReviewDecision('subjectContent', d)}
          />
        </div>
      </section>

      {/* Part 2: Personal Library of Pedagogical Findings + Tech Methods */}
      <section className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-6 sm:p-7 space-y-6">
        <PersonalFindingsPanel
          findingsLibrary={findingsLibrary}
          selectedFindingIds={selectedFindingIds}
          onToggleFinding={onToggleFinding}
          onAddCustomFinding={onAddCustomFinding}
          onDeleteCustomFinding={onDeleteCustomFinding}
        />

        <hr className="border-slate-100" />

        {/* Unified Class Organization Model */}
        {onChangeClassOrganization && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/45 p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-amber-600" />
              <h4 className="text-sm font-bold text-slate-900">
                Единая модель организации класса (согласуется со сценарием, кейсами и ролями)
              </h4>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Формат работы
                </label>
                <select
                  value={classOrg.primaryWorkForm}
                  onChange={(e) =>
                    onChangeClassOrganization({
                      ...classOrg,
                      primaryWorkForm: e.target.value,
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="Фронтальная">Фронтальная</option>
                  <option value="В парах">В парах</option>
                  <option value="В малых группах">В малых группах</option>
                  <option value="Индивидуальная">Индивидуальная</option>
                  <option value="Смешанная (фронтальная + малые группы)">Смешанная</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Число групп
                </label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={classOrg.groupCount}
                  onChange={(e) =>
                    onChangeClassOrganization({
                      ...classOrg,
                      groupCount: Math.max(1, Math.min(12, Number(e.target.value) || 1)),
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Правила и заметки
                </label>
                <input
                  type="text"
                  value={classOrg.notes}
                  onChange={(e) =>
                    onChangeClassOrganization({
                      ...classOrg,
                      notes: e.target.value,
                    })
                  }
                  placeholder="Напр. 4–5 чел., смена ролей..."
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Роли (через запятую)
                </label>
                <input
                  type="text"
                  value={classOrg.roles.join(', ')}
                  onChange={(e) =>
                    onChangeClassOrganization({
                      ...classOrg,
                      roles: e.target.value
                        .split(',')
                        .map((r) => r.trim())
                        .filter(Boolean),
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>
          </div>
        )}

        <hr className="border-slate-100" />

        {/* Methods linked to Selected Supporting Technologies */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-slate-900">
                Методы и приёмы дополнительных технологий
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                Отметьте приёмы, которые войдут в карту урока, или добавьте быстрый приём ниже.
              </p>
            </div>
            <span className="text-xs font-semibold text-amber-700 tabular-nums">
              Активно: {methods.filter((m) => m.selected).length} из {methods.length}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {methods.map((method) => (
              <button
                key={method.id}
                type="button"
                aria-pressed={method.selected}
                onClick={() => toggleMethod(method.id)}
                className={`flex items-start justify-between gap-3 p-3.5 rounded-xl border text-left transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                  method.selected
                    ? 'border-amber-400 bg-amber-50/60 shadow-[0_0_0_1px_rgba(245,158,11,0.35)]'
                    : 'border-slate-200 bg-white hover:border-slate-300 opacity-75'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-500 font-medium">
                    {method.technologyName} · {method.stageHint}
                  </div>
                  <div className="text-sm font-bold text-slate-900 mt-0.5">{method.name}</div>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">{method.description}</p>
                </div>
                <span
                  aria-hidden="true"
                  className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 mt-0.5 ${
                    method.selected
                      ? 'bg-amber-500 border-amber-500 text-white'
                      : 'border-slate-300 bg-white'
                  }`}
                >
                  {method.selected && <Check className="w-3.5 h-3.5 stroke-[2.75]" />}
                </span>
              </button>
            ))}
          </div>

          {/* Add Custom Method */}
          <form onSubmit={addCustomMethod} className="pt-2 grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="text"
              aria-label="Название своего методического приёма"
              value={newMethodName}
              onChange={(e) => setNewMethodName(e.target.value)}
              placeholder="Быстро добавить приём (например, «Синквейн»)"
              className="sm:col-span-4 rounded-xl border border-slate-200 px-3.5 py-2 text-xs sm:text-sm text-slate-900 focus:border-amber-400 focus:outline-none"
            />
            <input
              type="text"
              aria-label="Краткое описание своего приёма"
              value={newMethodDesc}
              onChange={(e) => setNewMethodDesc(e.target.value)}
              placeholder="Краткое описание применения на уроке..."
              className="sm:col-span-6 rounded-xl border border-slate-200 px-3.5 py-2 text-xs sm:text-sm text-slate-900 focus:border-amber-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!newMethodName.trim()}
              className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold px-3 py-2 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Добавить
            </button>
          </form>
        </div>

        <div className="pt-2">
          <StageExpertReviewPanel
            target="technologies"
            review={getReview('technologies')}
            isStale={isExpertReviewStale(draft, 'technologies')}
            isLoading={reviewingTarget === 'technologies'}
            onRunReview={() => onRunStageReview('technologies')}
            onAcceptProposal={(p) => onAcceptReviewProposal('technologies', p)}
            onSetDecision={(d) => onSetReviewDecision('technologies', d)}
          />
        </div>
      </section>

      {/* Part 3: Detailed Stage-by-Stage Lesson Plan + Honest Micro-Timing + Adaptive Branches */}
      <section className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-6 sm:p-7 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-slate-900">
                3. Детализированный план урока по этапам
              </h3>
              {onToggleLock && (
                <button
                  type="button"
                  onClick={() => onToggleLock('stages')}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border cursor-pointer ${
                    stagesLocked
                      ? 'bg-amber-100 border-amber-300 text-amber-900'
                      : 'bg-white border-slate-200 text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {stagesLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                  {stagesLocked ? 'Этапы защищены' : 'Закрепить этапы'}
                </button>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              Модель: <strong className="text-slate-700">{primaryModel.shortName}</strong> · Соответствие структуре:{' '}
              <span
                data-testid="structure-compliance-pct"
                className={
                  compliance.inOrder && compliance.compliancePercent >= 75
                    ? 'font-bold text-emerald-700'
                    : !compliance.inOrder || compliance.compliancePercent < 45
                    ? 'font-bold text-rose-700'
                    : 'font-bold text-amber-700'
                }
              >
                {compliance.compliancePercent}%
              </span>
              {!compliance.inOrder && (
                <span className="ml-2 text-rose-700 font-semibold">
                  · нарушен порядок этапов ({compliance.orderViolations})
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div
              data-testid="duration-status"
              className={`inline-flex items-center gap-1.5 text-xs font-mono font-medium tabular-nums ${
                durationInfo.status === 'exact'
                  ? 'text-emerald-700'
                  : durationInfo.status === 'over' || durationInfo.status === 'invalid'
                  ? 'text-rose-700'
                  : 'text-amber-700'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>{durationInfo.label}</span>
            </div>
            <button
              type="button"
              onClick={applyCanonicalSkeleton}
              title={`Заполнить канонические этапы модели «${primaryModel.name}» на ${targetDuration} мин`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Layers className="w-3.5 h-3.5" />
              Применить структуру технологии
            </button>
            <button
              type="button"
              onClick={addStage}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Этап
            </button>
          </div>
        </div>

        {/* Honest Micro-Timing Budget Panel (LearningActivity Single Source of Truth) */}
        <div
          className={`rounded-xl border p-4 space-y-2.5 text-xs ${
            honestTiming.isOverloaded
              ? 'border-rose-300 bg-rose-50/50'
              : honestTiming.parallelOverflows.length > 0
              ? 'border-amber-300 bg-amber-50/50'
              : 'border-slate-200 bg-slate-50/50'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-amber-600" />
              Честный микрохронометраж активностей (LearningActivity):{' '}
              <span className="font-mono tabular-nums">
                {honestTiming.activitiesMinutes} / {honestTiming.targetMinutes} мин
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-nums">
              {honestTiming.isOverloaded ? (
                <span className="text-rose-700 font-bold">
                  Перегрузка: +{honestTiming.overloadMinutes} мин!
                </span>
              ) : (
                <span className="text-emerald-700 font-semibold">
                  Резерв: {honestTiming.reserveMinutes} мин
                </span>
              )}
              <span className="text-slate-500">
                Банк вне урока: {honestTiming.optionalBankMinutes} мин
              </span>
            </div>
          </div>

          {Object.entries(honestTiming.byKind).some(([, mins]) => mins > 0) && (
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(honestTiming.byKind)
                .filter(([, mins]) => mins > 0)
                .map(([kind, mins]) => (
                  <span
                    key={kind}
                    className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[11px] text-slate-700 tabular-nums"
                  >
                    {ACTIVITY_KIND_LABELS[kind as LearningActivity['kind']] ?? kind}:{' '}
                    <strong>{mins} мин</strong>
                  </span>
                ))}
            </div>
          )}

          {honestTiming.parallelOverflows.length > 0 && (
            <div className="text-amber-900 text-[11px]">
              Превышение окна параллельных ветвлений:{' '}
              {honestTiming.parallelOverflows
                .map(
                  (o) =>
                    `ветвь ${o.branchId} (${o.parallelMinutes} мин > ${o.allowedMinutes} мин базового окна)`
                )
                .join('; ')}
            </div>
          )}
        </div>

        {stages.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center space-y-3">
            <p className="text-sm text-slate-500">
              План урока пока не сформирован. Сгенерируйте этапы с AI, примените каноническую структуру «{primaryModel.shortName}» или добавьте этап вручную.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={applyCanonicalSkeleton}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 text-sm font-semibold cursor-pointer"
              >
                <Layers className="w-4 h-4" />
                Применить скелет «{primaryModel.shortName}»
              </button>
              <button
                type="button"
                onClick={addStage}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Создать первый этап
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {stages.map((stage, index) => {
              const isImproveOpen = openImproveStageId === stage.id;
              const isThisImproving = improvingStageId === stage.id;
              const stageActivities = activities.filter((a) => a.stageId === stage.id);
              return (
                <div
                  key={stage.id}
                  className="rounded-xl border border-slate-200/90 bg-slate-50/40 p-4 sm:p-5 space-y-4"
                >
                  {/* Stage Header Row */}
                  <div className="flex flex-wrap items-center gap-2.5">
                    <input
                      type="text"
                      aria-label={`Название этапа ${index + 1}`}
                      value={stage.title}
                      onChange={(e) => updateStage(stage.id, { title: e.target.value })}
                      className="flex-1 min-w-[200px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-bold text-slate-900 focus:border-amber-400 focus:outline-none"
                    />

                    <div className="flex items-center gap-1.5">
                      <label htmlFor={`dur-${stage.id}`} className="text-xs text-slate-500">
                        Мин:
                      </label>
                      <input
                        id={`dur-${stage.id}`}
                        type="number"
                        min={1}
                        max={90}
                        value={stage.durationMinutes}
                        onChange={(e) =>
                          updateStage(stage.id, {
                            durationMinutes: Math.max(1, Number(e.target.value) || 1),
                          })
                        }
                        className="w-16 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-mono font-semibold text-slate-900 tabular-nums text-center focus:border-amber-400 focus:outline-none"
                      />
                    </div>

                    <button
                      type="button"
                      aria-expanded={isImproveOpen}
                      onClick={() =>
                        setOpenImproveStageId(isImproveOpen ? null : stage.id)
                      }
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                        isImproveOpen
                          ? 'border-amber-400 bg-amber-100 text-amber-950'
                          : 'border-slate-200 bg-white hover:border-amber-300 text-slate-700'
                      }`}
                    >
                      {isThisImproving ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600" />
                      ) : (
                        <Wand2 className="w-3.5 h-3.5 text-amber-600" />
                      )}
                      Улучшить этап
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={() => moveStage(index, -1)}
                        aria-label={`Переместить этап «${stage.title}» выше`}
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-white hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={index === stages.length - 1}
                        onClick={() => moveStage(index, 1)}
                        aria-label={`Переместить этап «${stage.title}» ниже`}
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-white hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeStage(stage.id)}
                        aria-label={`Удалить этап «${stage.title}»`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Surgical Single-Stage AI Refinement Drawer */}
                  {isImproveOpen && (
                    <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-3.5 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900">
                          Точечное улучшение этапа с Аурой (название и {stage.durationMinutes} мин сохраняются)
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {STAGE_IMPROVEMENT_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            disabled={isThisImproving}
                            onClick={() => handleTriggerImprove(stage, preset.instruction)}
                            className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-amber-100 border border-amber-200 text-xs font-semibold text-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          aria-label={`Свой запрос на улучшение этапа «${stage.title}»`}
                          value={customImprovePrompt}
                          onChange={(e) => setCustomImprovePrompt(e.target.value)}
                          placeholder="Или напишите свою задачу (напр.: добавь работу с картой и блиц-вопрос)..."
                          className="flex-1 rounded-lg border border-amber-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-amber-400 focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={isThisImproving || !customImprovePrompt.trim()}
                          onClick={() => handleTriggerImprove(stage, customImprovePrompt)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap"
                        >
                          {isThisImproving ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="w-3.5 h-3.5" />
                          )}
                          Применить
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Editable Stage Goal */}
                  <div>
                    <label htmlFor={`goal-${stage.id}`} className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Цель этапа (дидактическая задача)
                    </label>
                    <input
                      id={`goal-${stage.id}`}
                      type="text"
                      data-testid={`stage-goal-input-${index}`}
                      value={stage.stageGoal ?? ''}
                      onChange={(e) => updateStage(stage.id, { stageGoal: e.target.value })}
                      placeholder="Кратко: чего именно мы достигаем на этом этапе урока..."
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-amber-400 focus:outline-none"
                    />
                  </div>

                  {/* Method & Work Form */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor={`method-${stage.id}`} className="block text-[11px] font-semibold text-slate-500 mb-1">
                        Приём / метод
                      </label>
                      <input
                        id={`method-${stage.id}`}
                        type="text"
                        value={stage.methodUsed}
                        onChange={(e) => updateStage(stage.id, { methodUsed: e.target.value })}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-amber-400 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor={`form-${stage.id}`} className="block text-[11px] font-semibold text-slate-500 mb-1">
                        Форма организации работы
                      </label>
                      <input
                        id={`form-${stage.id}`}
                        type="text"
                        value={stage.workForm}
                        onChange={(e) => updateStage(stage.id, { workForm: e.target.value })}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-amber-400 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Teacher & Student Activity */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor={`teacher-${stage.id}`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Деятельность учителя
                      </label>
                      <textarea
                        id={`teacher-${stage.id}`}
                        rows={3}
                        value={stage.teacherActivity}
                        onChange={(e) => updateStage(stage.id, { teacherActivity: e.target.value })}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 leading-relaxed focus:border-amber-400 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor={`student-${stage.id}`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Деятельность обучающихся
                      </label>
                      <textarea
                        id={`student-${stage.id}`}
                        rows={3}
                        value={stage.studentActivity}
                        onChange={(e) => updateStage(stage.id, { studentActivity: e.target.value })}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 leading-relaxed focus:border-amber-400 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* UUD & Expected Outcome */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor={`uud-${stage.id}`} className="block text-[11px] font-semibold text-slate-500 mb-1">
                        Формируемые УУД
                      </label>
                      <input
                        id={`uud-${stage.id}`}
                        type="text"
                        value={stage.uudFormed}
                        onChange={(e) => updateStage(stage.id, { uudFormed: e.target.value })}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-amber-400 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor={`out-${stage.id}`} className="block text-[11px] font-semibold text-slate-500 mb-1">
                        Планируемый результат этапа
                      </label>
                      <input
                        id={`out-${stage.id}`}
                        type="text"
                        value={stage.expectedOutcome}
                        onChange={(e) => updateStage(stage.id, { expectedOutcome: e.target.value })}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-amber-400 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Canonical LearningActivities bound to stage.id */}
                  {onUpsertActivity && (
                    <div className="pt-2 border-t border-slate-200/70 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-slate-700">
                          Микроактивности этапа (LearningActivity · {stageActivities.length})
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpsertActivity({
                              id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                              stageId: stage.id,
                              order: stageActivities.length + 1,
                              title: 'Учебная активность этапа',
                              kind: 'discussion',
                              minutes: Math.max(2, Math.min(5, stage.durationMinutes)),
                              teacherAction: '',
                              studentCognitiveAction: '',
                              workForm: stage.workForm || 'Фронтальная',
                              outcomeIds: (draft.learningOutcomes ?? [])
                                .filter((o) => o.isPriority)
                                .slice(0, 1)
                                .map((o) => o.id),
                              evidenceIds: [],
                              criterionIds: [],
                              sourceIds: [],
                              resourceIds: [],
                              branchType: 'core',
                            })
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 hover:underline cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          Микроактивность
                        </button>
                      </div>
                      {stageActivities.length > 0 && (
                        <div className="space-y-1.5">
                          {stageActivities.map((act) => (
                            <div
                              key={act.id}
                              className="rounded-lg border border-slate-200 bg-white px-3 py-2 flex flex-wrap items-center gap-2 text-xs"
                            >
                              <input
                                type="text"
                                value={act.title}
                                onChange={(e) =>
                                  onUpsertActivity({ ...act, title: e.target.value })
                                }
                                className="flex-1 min-w-[160px] font-semibold text-slate-800 border border-slate-200 rounded px-2 py-1 text-xs"
                              />
                              <select
                                value={act.kind}
                                onChange={(e) =>
                                  onUpsertActivity({
                                    ...act,
                                    kind: e.target.value as LearningActivity['kind'],
                                  })
                                }
                                className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px]"
                              >
                                {Object.entries(ACTIVITY_KIND_LABELS).map(([k, lbl]) => (
                                  <option key={k} value={k}>
                                    {lbl}
                                  </option>
                                ))}
                              </select>
                              <select
                                value={act.branchType}
                                onChange={(e) =>
                                  onUpsertActivity({
                                    ...act,
                                    branchType: e.target.value as LearningActivity['branchType'],
                                  })
                                }
                                className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px]"
                              >
                                <option value="core">Основная</option>
                                <option value="remedial">Поддержка</option>
                                <option value="extension">Углубление</option>
                                <option value="time_compressed">Сжатие времени</option>
                                <option value="alternative">Альтернативная</option>
                                <option value="parallel">Параллельная</option>
                              </select>
                              <input
                                type="number"
                                min={1}
                                max={30}
                                value={act.minutes}
                                onChange={(e) =>
                                  onUpsertActivity({
                                    ...act,
                                    minutes: Math.max(1, Number(e.target.value) || 1),
                                  })
                                }
                                className="w-12 rounded border border-slate-200 px-1.5 py-1 text-center font-mono text-[11px]"
                              />
                              <span className="text-[11px] text-slate-500">мин</span>
                              {onDeleteActivity && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteActivity(act.id)}
                                  className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                  aria-label="Удалить активность"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Adaptive Branches Editor (Clarification #5) */}
        {onUpsertAdaptiveBranch && (
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <GitBranch className="w-4 h-4 text-sky-600" />
                  Адаптивные ветви сценария ({branches.length})
                </h4>
                <p className="text-xs text-slate-500">
                  Запасные и параллельные траектории по ID активностей: если класс не справляется, опережает темп или не хватает времени.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpsertAdaptiveBranch({
                    id: `br-${Date.now()}`,
                    branchMode: 'alternative',
                    differentiationAxis: 'difficulty',
                    triggerCondition: 'struggling',
                    targetStageId: stages[0]?.id,
                    baseActivityId: activities[0]?.id ?? null,
                    alternativeActivityIds: [],
                    parallelActivityIds: [],
                    adaptationPlan: '',
                    preservedOutcomeIds: (draft.learningOutcomes ?? [])
                      .filter((o) => o.isPriority)
                      .slice(0, 1)
                      .map((o) => o.id),
                  })
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-900 text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Добавить ветвь
              </button>
            </div>

            {branches.length > 0 && (
              <div className="space-y-2.5">
                {branches.map((br) => (
                  <div
                    key={br.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/40 p-3.5 space-y-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={br.branchMode ?? 'alternative'}
                        onChange={(e) =>
                          onUpsertAdaptiveBranch({
                            ...br,
                            branchMode: e.target.value as AdaptiveBranch['branchMode'],
                          })
                        }
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold"
                      >
                        <option value="alternative">Альтернативная ветвь</option>
                        <option value="parallel">Параллельное выполнение</option>
                        <option value="remedial">Поддержка при трудностях</option>
                        <option value="extension">Углубление</option>
                        <option value="time_compression">Сжатие при дефиците времени</option>
                      </select>
                      <select
                        value={br.differentiationAxis ?? 'difficulty'}
                        onChange={(e) =>
                          onUpsertAdaptiveBranch({
                            ...br,
                            differentiationAxis: e.target
                              .value as AdaptiveBranch['differentiationAxis'],
                          })
                        }
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
                      >
                        <option value="difficulty">Ось: сложность</option>
                        <option value="pace">Ось: темп</option>
                        <option value="role">Ось: роль</option>
                        <option value="alternative_activity">Ось: альтернативная активность</option>
                        <option value="time_budget">Ось: бюджет времени</option>
                      </select>
                      <select
                        value={br.baseActivityId ?? ''}
                        onChange={(e) =>
                          onUpsertAdaptiveBranch({
                            ...br,
                            baseActivityId: e.target.value || null,
                          })
                        }
                        className="flex-1 min-w-[160px] rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
                      >
                        <option value="">Базовая активность не выбрана</option>
                        {activities.map((a) => (
                          <option key={a.id} value={a.id}>
                            [{a.id}] {a.title} ({a.minutes} мин)
                          </option>
                        ))}
                      </select>
                      {onDeleteAdaptiveBranch && (
                        <button
                          type="button"
                          onClick={() => onDeleteAdaptiveBranch(br.id)}
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                          aria-label="Удалить ветвь"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      <select
                        value={br.triggerCondition}
                        onChange={(e) =>
                          onUpsertAdaptiveBranch({
                            ...br,
                            triggerCondition: e.target
                              .value as AdaptiveBranch['triggerCondition'],
                          })
                        }
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                      >
                        <option value="struggling">Триггер: класс испытывает затруднения</option>
                        <option value="fast_finishers">Триггер: опережающий темп / сильная группа</option>
                        <option value="time_shortage">Триггер: дефицит времени на уроке</option>
                        <option value="role_differentiation">Триггер: ролевая дифференциация</option>
                        <option value="alternative_path">Триггер: альтернативная траектория</option>
                      </select>
                      <input
                        type="text"
                        value={br.adaptationPlan}
                        onChange={(e) =>
                          onUpsertAdaptiveBranch({ ...br, adaptationPlan: e.target.value })
                        }
                        placeholder="Действие учителя и учеников (как сохраняем приоритетный результат)..."
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="pt-2">
          <StageExpertReviewPanel
            target="lessonPlan"
            review={getReview('lessonPlan')}
            isStale={isExpertReviewStale(draft, 'lessonPlan')}
            isLoading={reviewingTarget === 'lessonPlan'}
            disabled={stages.length === 0}
            disabledHint="Добавьте хотя бы один этап урока, чтобы запустить экспертизу сценария и хронометража."
            onRunReview={() => onRunStageReview('lessonPlan')}
            onAcceptProposal={(p) => onAcceptReviewProposal('lessonPlan', p)}
            onSetDecision={(d) => onSetReviewDecision('lessonPlan', d)}
          />
        </div>
      </section>
    </div>
  );
}
