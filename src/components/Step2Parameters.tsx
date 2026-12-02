import { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Globe,
  Layers,
  Loader2,
  Plus,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { VALUE_ORIENTATION_PRESETS } from '../data/catalogs';
import type {
  ClassroomProfile,
  ContentScope,
  ExpertReview,
  ExpertReviewProposal,
  FgosLevel,
  LessonLevel,
  LessonParameters,
} from '../types/lesson';
import { inferFgosLevelFromGrade } from '../utils/lessonLogic';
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

interface Step2ParametersProps {
  parameters: LessonParameters;
  subject: string;
  classroomProfiles?: ClassroomProfile[];
  selectedClassroomProfileId?: string;
  isGeneratingSuperObjective: boolean;
  isCheckingNormative?: boolean;
  isGeneratingContentScope?: boolean;
  aiError: string | null;
  review?: ExpertReview | null;
  isReviewStale: boolean;
  isReviewing: boolean;
  onChange: (next: LessonParameters) => void;
  onSelectClassroomProfile?: (profileId: string | undefined) => void;
  onGenerateSuperObjective: () => void;
  onCheckNormative?: (forceWebSearch?: boolean) => void;
  onGenerateContentScope?: () => void;
  onRunReview: () => void;
  onAcceptReviewProposal: (proposal: ExpertReviewProposal) => void;
  onSetReviewDecision: (decision: 'accepted' | 'keep_own') => void;
}

export function Step2Parameters({
  parameters,
  subject,
  classroomProfiles = [],
  selectedClassroomProfileId,
  isGeneratingSuperObjective,
  isCheckingNormative = false,
  isGeneratingContentScope = false,
  aiError,
  review,
  isReviewStale,
  isReviewing,
  onChange,
  onSelectClassroomProfile,
  onGenerateSuperObjective,
  onCheckNormative,
  onGenerateContentScope,
  onRunReview,
  onAcceptReviewProposal,
  onSetReviewDecision,
}: Step2ParametersProps) {
  const [newIncludedConcept, setNewIncludedConcept] = useState('');
  const [newExcludedItem, setNewExcludedItem] = useState('');

  const contentScope: ContentScope = parameters.contentScope ?? {
    includedConcepts: [],
    includedFactsOrDates: [],
    includedPersonalities: [],
    excludedOutOfScope: [],
    scopeNotes: '',
  };

  const updateScope = (patch: Partial<ContentScope>) => {
    onChange({
      ...parameters,
      contentScope: { ...contentScope, ...patch },
    });
  };

  const handleGradeChange = (grade: string) => {
    const inferredFgos = inferFgosLevelFromGrade(grade);
    onChange({
      ...parameters,
      grade,
      fgosLevel: grade.trim() ? inferredFgos : parameters.fgosLevel,
    });
  };

  const appendValuePreset = (preset: string) => {
    const current = (parameters.valueOrientations ?? '').trim();
    if (current.toLowerCase().includes(preset.toLowerCase())) return;
    const next = current ? `${current}; ${preset}` : preset;
    onChange({ ...parameters, valueOrientations: next });
  };

  const norm = parameters.normativeAlignment;

  return (
    <div className="space-y-6">
      <section
        aria-label="Параметры урока"
        className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-6 sm:p-8"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8">
          {/* Left Column: Core lesson inputs */}
          <div className="lg:col-span-7 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="lesson-grade" className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Класс <span className="text-rose-500">*</span>
                </label>
                <input
                  id="lesson-grade"
                  type="text"
                  value={parameters.grade}
                  onChange={(e) => handleGradeChange(e.target.value)}
                  placeholder="Например: 8"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/20 transition-colors"
                />
              </div>

              <div>
                <label htmlFor="lesson-duration" className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Длительность (мин)
                </label>
                <input
                  id="lesson-duration"
                  type="number"
                  min={15}
                  max={180}
                  value={parameters.durationMinutes}
                  onChange={(e) =>
                    onChange({
                      ...parameters,
                      durationMinutes: Math.max(15, Math.min(180, Number(e.target.value) || 45)),
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 tabular-nums focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/20 transition-colors"
                />
              </div>
            </div>

            <div>
              <label htmlFor="lesson-topic" className="block text-xs font-semibold text-slate-600 mb-1.5">
                Тема урока <span className="text-rose-500">*</span>
              </label>
              <input
                id="lesson-topic"
                type="text"
                value={parameters.topic}
                onChange={(e) => onChange({ ...parameters, topic: e.target.value })}
                placeholder={
                  subject
                    ? `Введите тему урока по предмету «${subject}»`
                    : 'Введите тему урока'
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/20 transition-colors"
              />
            </div>

            <div>
              <label htmlFor="lesson-umk" className="block text-xs font-semibold text-slate-600 mb-1.5">
                УМК (Учебно-методический комплекс)
              </label>
              <input
                id="lesson-umk"
                type="text"
                value={parameters.umk}
                onChange={(e) => onChange({ ...parameters, umk: e.target.value })}
                placeholder="Например: Просвещение, под ред. А. В. Торкунова"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/20 transition-colors"
              />
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label htmlFor="lesson-super-objective" className="text-xs font-semibold text-slate-600">
                  Сверхзадача (Воспитательный идеал)
                </label>
                <button
                  type="button"
                  disabled={isGeneratingSuperObjective || !parameters.topic.trim()}
                  onClick={onGenerateSuperObjective}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-amber-50 border border-slate-200 hover:border-amber-300 text-xs font-semibold text-slate-700 hover:text-amber-900 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
                >
                  {isGeneratingSuperObjective ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                  )}
                  Сгенерировать AI
                </button>
              </div>
              <textarea
                id="lesson-super-objective"
                rows={4}
                value={parameters.superObjective}
                onChange={(e) => onChange({ ...parameters, superObjective: e.target.value })}
                placeholder="Главный воспитательный идеал. Сгенерируйте с помощью AI или напишите вручную."
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/20 transition-colors resize-y"
              />
              {aiError && (
                <p role="alert" className="mt-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                  {aiError}
                </p>
              )}
            </div>
          </div>

          {/* Right Column: Level, Inclusive Class, FGOS/FOP Standards */}
          <div className="lg:col-span-5 space-y-5">
            <div className="flex flex-wrap items-end gap-4">
              <div className="flex-1 min-w-[160px]">
                <label htmlFor="lesson-level" className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Уровень
                </label>
                <select
                  id="lesson-level"
                  value={parameters.level}
                  onChange={(e) => onChange({ ...parameters, level: e.target.value as LessonLevel })}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/20 transition-colors cursor-pointer"
                >
                  <option value="basic">Базовый</option>
                  <option value="advanced">Продвинутый</option>
                </select>
              </div>

              <div className="flex items-center gap-3 pb-2">
                <span id="inclusive-label" className="text-xs font-semibold text-slate-700 whitespace-nowrap">
                  Инклюзивный класс
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={parameters.inclusiveClass}
                  aria-labelledby="inclusive-label"
                  onClick={() =>
                    onChange({ ...parameters, inclusiveClass: !parameters.inclusiveClass })
                  }
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                    parameters.inclusiveClass ? 'bg-amber-400' : 'bg-slate-200'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200 ${
                      parameters.inclusiveClass ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>

            {parameters.inclusiveClass && (
              <div>
                <label htmlFor="inclusive-notes" className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Особенности адаптации для ОВЗ (необязательно)
                </label>
                <input
                  id="inclusive-notes"
                  type="text"
                  value={parameters.inclusiveNotes}
                  onChange={(e) => onChange({ ...parameters, inclusiveNotes: e.target.value })}
                  placeholder="Например: визуальные опоры, алгоритм действий, доп. время"
                  className="w-full rounded-xl border border-amber-200 bg-amber-50/30 px-3.5 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-amber-400 focus:outline-none"
                />
              </div>
            )}

            {/* Classroom Profile Selector */}
            {onSelectClassroomProfile && classroomProfiles.length > 0 && (
              <div className="rounded-xl border border-slate-200/90 bg-slate-50/50 p-3.5 space-y-2">
                <label
                  htmlFor="classroom-profile-select"
                  className="text-xs font-bold text-slate-800 flex items-center gap-1.5"
                >
                  <Users className="w-3.5 h-3.5 text-amber-600" />
                  Обезличенный профиль класса
                </label>
                <select
                  id="classroom-profile-select"
                  value={selectedClassroomProfileId ?? ''}
                  onChange={(e) =>
                    onSelectClassroomProfile(e.target.value || undefined)
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-amber-400 focus:outline-none cursor-pointer"
                >
                  <option value="">Без привязки к профилю класса</option>
                  {classroomProfiles.map((cp) => (
                    <option key={cp.id} value={cp.id}>
                      {cp.label} ({cp.grade} кл.)
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* FGOS / FOP Standards Panel */}
            <div>
              <h3 className="text-sm font-bold text-slate-900 mb-2.5">
                Требования стандартов (ФГОС/ФОП)
              </h3>
              <div className="rounded-xl border border-slate-200/90 bg-slate-50/40 p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="fgos-level" className="text-xs font-medium text-slate-600">
                    Уровень ФГОС
                  </label>
                  <select
                    id="fgos-level"
                    value={parameters.fgosLevel}
                    onChange={(e) =>
                      onChange({ ...parameters, fgosLevel: e.target.value as FgosLevel })
                    }
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-amber-400 focus:outline-none cursor-pointer"
                  >
                    <option value="НОО (1-4)">НОО (1-4)</option>
                    <option value="ООО (5-9)">ООО (5-9)</option>
                    <option value="СОО (10-11)">СОО (10-11)</option>
                  </select>
                </div>

                <label className="flex items-center justify-between gap-3 cursor-pointer pt-1 border-t border-slate-200/70">
                  <span className="text-xs font-medium text-slate-600">
                    Учёт кодификатора ФИПИ (ОГЭ/ЕГЭ)
                  </span>
                  <input
                    type="checkbox"
                    checked={parameters.includeFipi}
                    onChange={(e) => onChange({ ...parameters, includeFipi: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-300 text-amber-500 focus:ring-amber-400 accent-amber-500 cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-xs font-medium text-slate-600">Учёт заданий ВПР</span>
                  <input
                    type="checkbox"
                    checked={parameters.includeVpr}
                    onChange={(e) => onChange({ ...parameters, includeVpr: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-300 text-amber-500 focus:ring-amber-400 accent-amber-500 cursor-pointer"
                  />
                </label>

                {onCheckNormative && (
                  <div className="pt-2 border-t border-slate-200/70 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isCheckingNormative || !parameters.topic.trim()}
                      onClick={() => onCheckNormative(false)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-500 text-slate-900 text-xs font-bold disabled:opacity-50 cursor-pointer"
                    >
                      {isCheckingNormative ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ShieldCheck className="w-3.5 h-3.5" />
                      )}
                      Сверить с ФГОС / ФОП
                    </button>
                    <button
                      type="button"
                      disabled={isCheckingNormative || !parameters.topic.trim()}
                      onClick={() => onCheckNormative(true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      <Globe className="w-3.5 h-3.5 text-sky-600" />
                      Веб-поиск
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Normative Alignment Card (FOP / FRP / FIPI / VPR + Non-forced Grade Dialogue) */}
      {norm && (
        <section
          aria-label="Результаты нормативной сверки ФГОС и ФОП"
          className={`rounded-2xl border p-5 sm:p-6 space-y-3 text-xs ${
            norm.gradeMatchStatus === 'dialogue_needed'
              ? 'border-amber-300 bg-amber-50/45'
              : 'border-emerald-200 bg-emerald-50/35'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
              {norm.gradeMatchStatus === 'dialogue_needed' ? (
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              )}
              <span>Нормативная сверка: {norm.documentVersion} ({norm.schoolYear})</span>
            </div>
            <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[11px] font-semibold text-slate-600">
              {norm.status === 'verified_local_db'
                ? 'Локальная база ФОП'
                : norm.status === 'verified_web'
                ? 'Веб-поиск ФГОС/ФИПИ'
                : norm.status === 'dialogue_needed'
                ? 'Уточнение класса'
                : 'Требуется проверка'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-slate-700">
            <div>
              <strong className="text-slate-900">Раздел ФРП: </strong>
              {norm.frpSection || '—'}
            </div>
            <div>
              <strong className="text-slate-900">Класс по ФОП: </strong>
              {norm.fopGrade || parameters.grade || '—'}
              {norm.fipiCodes.length > 0 && (
                <>
                  {' · '}
                  <strong className="text-slate-900">ФИПИ: </strong>
                  {norm.fipiCodes.join(', ')}
                </>
              )}
              {norm.vprTasks.length > 0 && (
                <>
                  {' · '}
                  <strong className="text-slate-900">ВПР: </strong>
                  {norm.vprTasks.join(', ')}
                </>
              )}
            </div>
          </div>

          {norm.gradeMatchStatus === 'dialogue_needed' && (
            <div className="rounded-xl bg-white border border-amber-200 p-3.5 space-y-2">
              <div className="font-semibold text-amber-900">
                Обнаружено отличие класса по ФОП ({norm.fopGrade} кл.) от выбранного ({parameters.grade} кл.)
              </div>
              <p className="text-slate-600 leading-relaxed">
                {norm.notes ||
                  'Система не навязывает смену класса: вы можете сохранить свой класс (углублённая программа, повторение, линейный курс) и зафиксировать контекст.'}
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={norm.teacherGradeContext ?? ''}
                  onChange={(e) =>
                    onChange({
                      ...parameters,
                      normativeAlignment: {
                        ...norm,
                        teacherGradeContext: e.target.value,
                      },
                    })
                  }
                  placeholder="Контекст вашей программы (например: повторение перед ОГЭ / школьный профиль)"
                  className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-900"
                />
                {norm.fopGrade && (
                  <button
                    type="button"
                    onClick={() => handleGradeChange(norm.fopGrade)}
                    className="px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-semibold cursor-pointer shrink-0"
                  >
                    Переключить на {norm.fopGrade} кл.
                  </button>
                )}
              </div>
            </div>
          )}

          {norm.citations && norm.citations.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {norm.citations
                .filter((c) => isSafeHttpUrl(c.url))
                .slice(0, 4)
                .map((cit, idx) => (
                  <a
                    key={`norm-cit-${idx}`}
                    href={cit.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-amber-300 text-[11px] text-slate-700 hover:text-amber-900"
                  >
                    <ExternalLink className="w-3 h-3 shrink-0" />
                    <span className="truncate max-w-[220px]">{cit.title || cit.url}</span>
                  </a>
                ))}
            </div>
          )}
        </section>
      )}

      {/* Preliminary Subject Core & ContentScope (Clarification #1: BEFORE Step 3 Outcomes/Criteria) */}
      <section
        aria-labelledby="content-scope-heading"
        className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-6 sm:p-7 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center shrink-0 mt-0.5">
              <Layers className="w-4 h-4" />
            </span>
            <div>
              <h2 id="content-scope-heading" className="text-base font-bold text-slate-900">
                Предварительное предметное ядро и границы содержания ({parameters.durationMinutes} мин)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Определите до утверждения целей и критериев на Шаге 3, что реально входит в один урок, а что сознательно выносится за рамки.
              </p>
            </div>
          </div>

          {onGenerateContentScope && (
            <button
              type="button"
              disabled={isGeneratingContentScope || !parameters.topic.trim()}
              onClick={onGenerateContentScope}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-900 text-xs font-bold disabled:opacity-50 cursor-pointer shrink-0"
            >
              {isGeneratingContentScope ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              Определить границы содержания
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Included in 45 min */}
          <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/25 p-4 space-y-2.5">
            <div className="text-xs font-bold text-emerald-900">
              Включаем в урок ({contentScope.includedConcepts.length} понятий / {contentScope.includedFactsOrDates.length} фактов)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {contentScope.includedConcepts.map((c, idx) => (
                <span
                  key={`sc-inc-${idx}`}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-emerald-200 text-xs text-slate-800"
                >
                  {c}
                  <button
                    type="button"
                    onClick={() =>
                      updateScope({
                        includedConcepts: contentScope.includedConcepts.filter((_, i) => i !== idx),
                      })
                    }
                    className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    aria-label="Убрать понятие"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
              {contentScope.includedConcepts.length === 0 && (
                <span className="text-xs text-slate-400">
                  Нажмите «Определить границы содержания» или добавьте ключевые понятия вручную.
                </span>
              )}
            </div>
            {contentScope.includedFactsOrDates.length > 0 && (
              <ul className="list-disc pl-4 text-xs text-slate-700 space-y-0.5 pt-1 border-t border-emerald-200/60">
                {contentScope.includedFactsOrDates.map((f, idx) => (
                  <li key={`sc-fact-${idx}`}>{f}</li>
                ))}
              </ul>
            )}
            <div className="flex gap-1.5 pt-1">
              <input
                type="text"
                value={newIncludedConcept}
                onChange={(e) => setNewIncludedConcept(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newIncludedConcept.trim()) {
                    e.preventDefault();
                    updateScope({
                      includedConcepts: [
                        ...contentScope.includedConcepts,
                        newIncludedConcept.trim(),
                      ],
                    });
                    setNewIncludedConcept('');
                  }
                }}
                placeholder="Добавить понятие или факт..."
                className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newIncludedConcept.trim()) return;
                  updateScope({
                    includedConcepts: [
                      ...contentScope.includedConcepts,
                      newIncludedConcept.trim(),
                    ],
                  });
                  setNewIncludedConcept('');
                }}
                className="px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-white hover:bg-emerald-50 text-emerald-800 text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Excluded out of scope */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 space-y-2.5">
            <div className="text-xs font-bold text-slate-800">
              Сознательно выносим за рамки {parameters.durationMinutes} мин ({contentScope.excludedOutOfScope.length})
            </div>
            <div className="flex flex-wrap gap-1.5">
              {contentScope.excludedOutOfScope.map((ex, idx) => (
                <span
                  key={`sc-exc-${idx}`}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs text-slate-600"
                >
                  {ex}
                  <button
                    type="button"
                    onClick={() =>
                      updateScope({
                        excludedOutOfScope: contentScope.excludedOutOfScope.filter(
                          (_, i) => i !== idx
                        ),
                      })
                    }
                    className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    aria-label="Убрать пункт"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
              {contentScope.excludedOutOfScope.length === 0 && (
                <span className="text-xs text-slate-400">
                  Укажите сюжеты, которые не успеют глубоко разобрать на этом уроке (перенос в ДЗ / следующий урок).
                </span>
              )}
            </div>
            <div className="flex gap-1.5 pt-1">
              <input
                type="text"
                value={newExcludedItem}
                onChange={(e) => setNewExcludedItem(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newExcludedItem.trim()) {
                    e.preventDefault();
                    updateScope({
                      excludedOutOfScope: [
                        ...contentScope.excludedOutOfScope,
                        newExcludedItem.trim(),
                      ],
                    });
                    setNewExcludedItem('');
                  }
                }}
                placeholder="Что выносим за рамки урока..."
                className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newExcludedItem.trim()) return;
                  updateScope({
                    excludedOutOfScope: [
                      ...contentScope.excludedOutOfScope,
                      newExcludedItem.trim(),
                    ],
                  });
                  setNewExcludedItem('');
                }}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {contentScope.scopeNotes && (
          <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5 leading-relaxed">
            <strong className="text-slate-800">Обоснование границ: </strong>
            {contentScope.scopeNotes}
          </p>
        )}
      </section>

      {/* Subject, Normative & Value Sources Section */}
      <section
        aria-labelledby="sources-section-heading"
        data-testid="step2-sources-section"
        className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-6 sm:p-8 space-y-5"
      >
        <div className="flex items-start gap-2.5">
          <span className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 mt-0.5">
            <BookOpen className="w-4 h-4" />
          </span>
          <div>
            <h2 id="sources-section-heading" className="text-base font-bold text-slate-900">
              Предметные, нормативные и ценностные источники
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Если параграф не загружен, Аура автоматически подключит веб-поиск для проверки исторических и научных фактов.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div>
            <label htmlFor="lesson-paragraph" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Содержание параграфа учебника (тезисы, фрагмент, ключевые факты)
            </label>
            <textarea
              id="lesson-paragraph"
              rows={4}
              value={parameters.textbookParagraph}
              onChange={(e) => onChange({ ...parameters, textbookParagraph: e.target.value })}
              placeholder="Вставьте выдержку из параграфа, ключевые термины, даты или формулы, на которых должен строиться урок..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 leading-relaxed focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/20 resize-y"
            />
          </div>

          <div>
            <label htmlFor="lesson-work-program" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Требования рабочей программы / ФРП по теме
            </label>
            <textarea
              id="lesson-work-program"
              rows={4}
              value={parameters.workProgramRequirements}
              onChange={(e) => onChange({ ...parameters, workProgramRequirements: e.target.value })}
              placeholder="Скопируйте планируемые результаты из ФРП / тематического планирования по вашей теме..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 leading-relaxed focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/20 resize-y"
            />
          </div>
        </div>

        <div className="space-y-2.5">
          <label htmlFor="lesson-value-orientations" className="block text-xs font-semibold text-slate-700">
            Воспитательные и ценностные ориентиры (традиционные духовно-нравственные ценности ФОП)
          </label>
          <textarea
            id="lesson-value-orientations"
            rows={2}
            value={parameters.valueOrientations}
            onChange={(e) => onChange({ ...parameters, valueOrientations: e.target.value })}
            placeholder="Например: патриотизм, уважение к исторической памяти, созидательный труд, научная честность..."
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 leading-relaxed focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/20 resize-y"
          />
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {VALUE_ORIENTATION_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => appendValuePreset(preset)}
                className="text-left text-[11px] font-medium px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50/70 hover:border-amber-300 hover:bg-amber-50 text-slate-700 transition-colors cursor-pointer"
              >
                + {preset}
              </button>
            ))}
          </div>
        </div>
      </section>

      <StageExpertReviewPanel
        target="parameters"
        review={review}
        isStale={isReviewStale}
        isLoading={isReviewing}
        disabled={!parameters.topic.trim()}
        disabledHint="Укажите тему урока, чтобы запустить экспертизу параметров и сверхзадачи."
        onRunReview={onRunReview}
        onAcceptProposal={onAcceptReviewProposal}
        onSetDecision={onSetReviewDecision}
      />
    </div>
  );
}
