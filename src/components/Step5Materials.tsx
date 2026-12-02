import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  GitBranch,
  Link2,
  Loader2,
  PlayCircle,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { REFLECTION_TEMPLATES } from '../data/catalogs';
import { computeAlignmentMatrix, validateGraphIntegrity } from '../domain/lessonGraph';
import type {
  AdvancedMaterialItem,
  AdvancedMaterialType,
  AssessmentCriterion,
  DidacticMaterials,
  ExpertReviewProposal,
  ExpertReviewTarget,
  LessonDraft,
  LessonPresentation,
  SourceAllowedUsage,
  SourceMaterialType,
  SourceRecord,
  SourceVerificationStatus,
  WorksheetTask,
} from '../types/lesson';
import {
  calculateGradeScale,
  calculateMaxRubricPoints,
  getStaleMaterialFlags,
  isExpertReviewStale,
} from '../utils/lessonLogic';
import { AdvancedMaterialsPanel } from './AdvancedMaterialsPanel';
import { PresentationEditor } from './PresentationEditor';
import { StageExpertReviewPanel } from './StageExpertReviewPanel';

export type MaterialsTab =
  | 'assessment'
  | 'didactics'
  | 'presentation'
  | 'reflection'
  | 'alignment'
  | 'rehearsal';

interface Step5MaterialsProps {
  draft: LessonDraft;
  materials: DidacticMaterials;
  presentation: LessonPresentation;
  inclusiveClass: boolean;
  initialTab?: MaterialsTab;
  isGenerating: boolean;
  isGeneratingPresentation: boolean;
  isGeneratingRehearsal?: boolean;
  generatingAdvancedType: AdvancedMaterialType | null;
  reviewingTarget: ExpertReviewTarget | null;
  aiError: string | null;
  onChange: (next: DidacticMaterials) => void;
  onChangePresentation: (next: LessonPresentation) => void;
  onGenerateMaterials: () => void;
  onGeneratePresentation: () => void;
  onGenerateRehearsal?: () => void;
  onGenerateAdvancedMaterial: (type: AdvancedMaterialType) => void;
  onSendAdvancedToSlide: (item: AdvancedMaterialItem) => void;
  onRunStageReview: (target: ExpertReviewTarget) => void;
  onAcceptReviewProposal: (target: ExpertReviewTarget, proposal: ExpertReviewProposal) => void;
  onSetReviewDecision: (target: ExpertReviewTarget, decision: 'accepted' | 'keep_own') => void;
}

const SCENARIO_LABELS: Record<string, string> = {
  strong_class: 'Сильный класс (опережает темп)',
  struggling_class: 'Класс с трудностями / пробелами',
  skeptical_class: 'Скептичный / дискуссионный класс',
  time_shortage: 'Дефицит времени (-7…10 минут)',
};

export function Step5Materials({
  draft,
  materials,
  presentation,
  inclusiveClass,
  initialTab = 'assessment',
  isGenerating,
  isGeneratingPresentation,
  isGeneratingRehearsal = false,
  generatingAdvancedType,
  reviewingTarget,
  aiError,
  onChange,
  onChangePresentation,
  onGenerateMaterials,
  onGeneratePresentation,
  onGenerateRehearsal,
  onGenerateAdvancedMaterial,
  onSendAdvancedToSlide,
  onRunStageReview,
  onAcceptReviewProposal,
  onSetReviewDecision,
}: Step5MaterialsProps) {
  const [activeTab, setActiveTab] = useState<MaterialsTab>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const maxPoints = calculateMaxRubricPoints(materials.criteria);
  const gradeScale = calculateGradeScale(maxPoints);
  const staleFlags = getStaleMaterialFlags(draft);
  const alignmentRows = useMemo(() => computeAlignmentMatrix(draft), [draft]);
  const graphIntegrity = useMemo(() => validateGraphIntegrity(draft), [draft]);
  const activities = draft.learningActivities ?? [];

  const updateTask = (id: string, patch: Partial<WorksheetTask>) => {
    onChange({
      ...materials,
      worksheetTasks: materials.worksheetTasks.map((t) =>
        t.id === id ? { ...t, ...patch } : t
      ),
    });
  };

  const updateTaskSourceRecord = (
    task: WorksheetTask,
    patch: Partial<SourceRecord>
  ) => {
    const base: SourceRecord = task.sourceRecord ?? {
      id: task.sourceId || `src-${task.id}`,
      title: `Источник к «${task.title}»`,
      excerpt: task.sourceMaterial ?? '',
      attribution: '',
      materialType: 'adapted_document',
      verificationStatus: 'unverified',
      allowedUsage: 'motivation',
    };
    const nextRecord: SourceRecord = { ...base, ...patch };
    updateTask(task.id, {
      sourceId: nextRecord.id,
      sourceRecord: nextRecord,
    });
  };

  const addTask = () => {
    onChange({
      ...materials,
      worksheetTasks: [
        ...materials.worksheetTasks,
        {
          id: `task-${Date.now()}`,
          level: inclusiveClass ? 'Инклюзивная адаптация' : 'Базовый',
          title: `Задание ${materials.worksheetTasks.length + 1}`,
          instruction: '',
          sourceMaterial: '',
          studentResponseFormat: '',
          answerHint: '',
          activityId: activities[0]?.id ?? null,
        },
      ],
    });
  };

  const removeTask = (id: string) => {
    onChange({
      ...materials,
      worksheetTasks: materials.worksheetTasks.filter((t) => t.id !== id),
    });
  };

  const updateCriterion = (id: string, patch: Partial<AssessmentCriterion>) => {
    onChange({
      ...materials,
      criteria: materials.criteria.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    });
  };

  const addCriterion = () => {
    onChange({
      ...materials,
      criteria: [
        ...materials.criteria,
        {
          id: `crit-${Date.now()}`,
          criterion: 'Новый критерий оценивания',
          assessedProduct: 'Ответ / таблица в рабочем листе',
          levelZero: 'Задание не выполнено или ответ не соответствует условию.',
          levelHigh: 'Полное, точное и самостоятельное выполнение задания.',
          levelMedium: 'Выполнение с 1–2 незначительными неточностями.',
          levelLow: 'Частичное выполнение с опорой на подсказки.',
          maxPoints: 3,
        },
      ],
    });
  };

  const removeCriterion = (id: string) => {
    onChange({
      ...materials,
      criteria: materials.criteria.filter((c) => c.id !== id),
    });
  };

  return (
    <div className="space-y-6">
      {/* AI Generation Banner (for didactic, assessment, and reflection tabs) */}
      {activeTab !== 'presentation' && activeTab !== 'rehearsal' && (
        <>
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Критерии оценивания, дидактика, матрица связей и репетиция урока
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                В логике обратного дизайна сначала уточните критерии оценивания (включая 0 баллов), затем соберите рабочий лист с 3-осевой разметкой источников и проведите репетицию.
              </p>
            </div>
            <button
              type="button"
              disabled={isGenerating}
              onClick={onGenerateMaterials}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-semibold text-sm shadow-sm disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {isGenerating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              {isGenerating ? 'Создаём материалы...' : 'Сгенерировать комплект с AI'}
            </button>
          </div>

          {aiError && (
            <div role="alert" className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-800">
              {aiError}
            </div>
          )}
        </>
      )}

      {((activeTab !== 'presentation' && staleFlags.materialsStale) ||
        (activeTab === 'presentation' && staleFlags.presentationStale)) && (
        <div
          role="status"
          data-testid="stale-materials-banner"
          className="rounded-xl bg-amber-50/90 border border-amber-200 px-4 py-3 text-xs sm:text-sm text-amber-950 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              После последнего обновления этого раздела вы меняли цели или этапы урока. Проверьте согласованность или обновите{' '}
              {activeTab === 'presentation' ? 'презентацию' : 'материалы'} с AI.
            </span>
          </div>
          <button
            type="button"
            disabled={activeTab === 'presentation' ? isGeneratingPresentation : isGenerating}
            onClick={activeTab === 'presentation' ? onGeneratePresentation : onGenerateMaterials}
            className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 text-xs font-bold text-amber-950 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            Обновить с AI
          </button>
        </div>
      )}

      {/* Segmented Tabs — Assessment FIRST per Backward Design requirement */}
      <div
        role="tablist"
        aria-label="Разделы дидактических материалов и презентации"
        className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-xl"
      >
        {(
          [
            { id: 'assessment', label: '1. Критерии оценивания' },
            { id: 'didactics', label: '2. Дидактика и задания' },
            {
              id: 'presentation',
              label:
                presentation.slides.length > 0
                  ? `3. Презентация (${presentation.slides.length})`
                  : '3. Презентация',
            },
            { id: 'reflection', label: '4. Рефлексия и ДЗ' },
            { id: 'alignment', label: '5. Матрица связей' },
            { id: 'rehearsal', label: '6. Репетиция урока' },
          ] as { id: MaterialsTab; label: string }[]
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                active
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Assessment Criteria & Grading Rubric (with assessedProduct & levelZero) */}
      {activeTab === 'assessment' && (
        <div className="space-y-6">
          <section className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-6 sm:p-7 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Критериальный рубрикатор оценивания (с объектом оценивания и 0 баллов)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Синхронизирован с обратным дизайном Шага 3. Дескриптор 0 баллов гарантирует, что пустая работа не получает 1 балл.
                </p>
              </div>
              <button
                type="button"
                onClick={addCriterion}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Критерий
              </button>
            </div>

            {materials.criteria.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center border border-dashed border-slate-200 rounded-xl">
                Критерии оценивания пока пусты. Сгенерируйте комплект с AI, спроектируйте обратный дизайн на Шаге 3 или добавьте критерий вручную.
              </p>
            ) : (
              <>
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-amber-50/80 border-b border-slate-200 text-slate-800">
                        <th className="p-3 font-bold w-[22%]">Критерий и объект оценивания</th>
                        <th className="p-3 font-bold w-[19%]">Высокий (макс.)</th>
                        <th className="p-3 font-bold w-[19%]">Средний (2 б.)</th>
                        <th className="p-3 font-bold w-[19%]">Базовый (1 б.)</th>
                        <th className="p-3 font-bold w-[21%] bg-rose-50/70 text-rose-900">
                          0 баллов (не выполнено)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {materials.criteria.map((c) => (
                        <tr key={c.id} className="align-top bg-white">
                          <td className="p-2.5 space-y-2">
                            <input
                              type="text"
                              aria-label="Название критерия"
                              value={c.criterion}
                              onChange={(e) => updateCriterion(c.id, { criterion: e.target.value })}
                              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold text-slate-900 focus:border-amber-400 focus:outline-none"
                            />
                            <input
                              type="text"
                              aria-label="Объект оценивания"
                              value={c.assessedProduct ?? ''}
                              onChange={(e) =>
                                updateCriterion(c.id, { assessedProduct: e.target.value })
                              }
                              placeholder="Объект (продукт ученика)..."
                              className="w-full rounded-lg border border-slate-200 bg-slate-50/60 px-2.5 py-1 text-[11px] text-slate-700 focus:border-amber-400 focus:outline-none"
                            />
                            <div className="flex items-center justify-between gap-2">
                              <label className="text-[11px] text-slate-500 flex items-center gap-1">
                                Макс. б.:
                                <input
                                  type="number"
                                  min={1}
                                  max={10}
                                  value={c.maxPoints}
                                  onChange={(e) =>
                                    updateCriterion(c.id, {
                                      maxPoints: Math.max(1, Number(e.target.value) || 3),
                                    })
                                  }
                                  className="w-12 rounded border border-slate-200 px-1.5 py-0.5 font-mono text-center tabular-nums text-slate-900"
                                />
                              </label>
                              <button
                                type="button"
                                onClick={() => removeCriterion(c.id)}
                                aria-label={`Удалить критерий «${c.criterion}»`}
                                className="text-slate-400 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                          <td className="p-2.5">
                            <textarea
                              rows={3}
                              aria-label={`Высокий уровень для «${c.criterion}»`}
                              value={c.levelHigh}
                              onChange={(e) => updateCriterion(c.id, { levelHigh: e.target.value })}
                              className="w-full rounded-lg border border-slate-200 p-2 text-slate-700 leading-relaxed focus:border-amber-400 focus:outline-none"
                            />
                          </td>
                          <td className="p-2.5">
                            <textarea
                              rows={3}
                              aria-label={`Средний уровень для «${c.criterion}»`}
                              value={c.levelMedium}
                              onChange={(e) => updateCriterion(c.id, { levelMedium: e.target.value })}
                              className="w-full rounded-lg border border-slate-200 p-2 text-slate-700 leading-relaxed focus:border-amber-400 focus:outline-none"
                            />
                          </td>
                          <td className="p-2.5">
                            <textarea
                              rows={3}
                              aria-label={`Базовый уровень для «${c.criterion}»`}
                              value={c.levelLow}
                              onChange={(e) => updateCriterion(c.id, { levelLow: e.target.value })}
                              className="w-full rounded-lg border border-slate-200 p-2 text-slate-700 leading-relaxed focus:border-amber-400 focus:outline-none"
                            />
                          </td>
                          <td className="p-2.5 bg-rose-50/20">
                            <textarea
                              rows={3}
                              aria-label={`Дескриптор 0 баллов для «${c.criterion}»`}
                              value={c.levelZero ?? ''}
                              onChange={(e) => updateCriterion(c.id, { levelZero: e.target.value })}
                              placeholder="Работа не выполнена или ответ не относится к заданию..."
                              className="w-full rounded-lg border border-rose-200 bg-white p-2 text-slate-700 leading-relaxed focus:border-amber-400 focus:outline-none"
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Automatic Score-to-Grade Conversion Strip */}
                <div className="pt-2 border-t border-slate-100">
                  <div className="text-xs font-bold text-slate-800 mb-2 tabular-nums">
                    Автоматическая шкала перевода баллов в отметку (максимум: {maxPoints} б.)
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {gradeScale.map((band) => (
                      <div
                        key={band.grade}
                        className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5"
                      >
                        <div className="text-xs font-bold text-slate-900">{band.grade}</div>
                        <div className="text-sm font-mono font-semibold text-amber-700 mt-0.5 tabular-nums">
                          {band.minPoints}–{band.maxPoints} б.
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </section>

          <StageExpertReviewPanel
            target="assessment"
            review={draft.expertReviews?.assessment ?? null}
            isStale={isExpertReviewStale(draft, 'assessment')}
            isLoading={reviewingTarget === 'assessment'}
            disabled={materials.criteria.length === 0 && !materials.reflection.techniqueName.trim()}
            disabledHint="Добавьте критерии оценивания или приём рефлексии, чтобы запустить экспертизу оценивания."
            onRunReview={() => onRunStageReview('assessment')}
            onAcceptProposal={(p) => onAcceptReviewProposal('assessment', p)}
            onSetDecision={(d) => onSetReviewDecision('assessment', d)}
          />
        </div>
      )}

      {/* Tab 2: Didactics (with 3-axis SourceRecord + stable activityId binding) */}
      {activeTab === 'didactics' && (
        <div className="space-y-6">
          <section className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-6 sm:p-7 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Задания рабочего листа (привязка к LearningActivity + 3 оси источников)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Каждое задание связывается с учебной активностью по стабильному ID. Если приводится текст/цитата, укажите её тип, статус проверки и допустимое использование.
                </p>
              </div>
              <button
                type="button"
                onClick={addTask}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Задание
              </button>
            </div>

            {materials.worksheetTasks.length === 0 ? (
              <p className="text-sm text-slate-500 py-4 text-center border border-dashed border-slate-200 rounded-xl">
                Задания пока не созданы. Нажмите «Сгенерировать комплект с AI» или добавьте вручную.
              </p>
            ) : (
              <div className="space-y-4">
                {materials.worksheetTasks.map((task) => {
                  const src = task.sourceRecord;
                  const hasIllegalProof =
                    src &&
                    src.allowedUsage === 'factual_evidence' &&
                    (src.materialType === 'literary_reconstruction' ||
                      src.verificationStatus === 'unverified' ||
                      src.verificationStatus === 'contradicted');

                  return (
                    <div
                      key={task.id}
                      className="rounded-xl border border-slate-200/90 bg-slate-50/40 p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center gap-2.5">
                        <select
                          aria-label="Уровень сложности задания"
                          value={task.level}
                          onChange={(e) =>
                            updateTask(task.id, {
                              level: e.target.value as WorksheetTask['level'],
                            })
                          }
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-amber-800 focus:border-amber-400 focus:outline-none cursor-pointer"
                        >
                          <option value="Базовый">Базовый</option>
                          <option value="Повышенный">Повышенный</option>
                          <option value="Инклюзивная адаптация">Инклюзивная адаптация</option>
                        </select>
                        <input
                          type="text"
                          aria-label="Заголовок задания"
                          value={task.title}
                          onChange={(e) => updateTask(task.id, { title: e.target.value })}
                          className="flex-1 min-w-[180px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-bold text-slate-900 focus:border-amber-400 focus:outline-none"
                        />
                        {activities.length > 0 && (
                          <select
                            aria-label="Привязка задания к активности урока"
                            value={task.activityId ?? ''}
                            onChange={(e) =>
                              updateTask(task.id, { activityId: e.target.value || null })
                            }
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 max-w-[220px]"
                          >
                            <option value="">Без привязки к LearningActivity</option>
                            {activities.map((a) => (
                              <option key={a.id} value={a.id}>
                                [{a.id}] {a.title} ({a.minutes} мин)
                              </option>
                            ))}
                          </select>
                        )}
                        <button
                          type="button"
                          onClick={() => removeTask(task.id)}
                          aria-label={`Удалить «${task.title}»`}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <textarea
                        rows={3}
                        aria-label={`Текст задания «${task.title}»`}
                        value={task.instruction}
                        onChange={(e) => updateTask(task.id, { instruction: e.target.value })}
                        placeholder="Формулировка задания для учеников..."
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm text-slate-800 leading-relaxed focus:border-amber-400 focus:outline-none"
                      />
                      <textarea
                        rows={2}
                        aria-label={`Исходный материал для «${task.title}»`}
                        value={task.sourceMaterial ?? ''}
                        onChange={(e) => updateTask(task.id, { sourceMaterial: e.target.value })}
                        placeholder="Исходный материал (фрагмент источника, таблица, данные, цитата или кейс — необязательно)..."
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 leading-relaxed focus:border-amber-400 focus:outline-none"
                      />

                      {/* 3-Axis Source Record Editor (whenever sourceMaterial or sourceRecord exists) */}
                      {(task.sourceMaterial?.trim() || src) && (
                        <div
                          className={`rounded-lg border p-2.5 space-y-2 text-[11px] ${
                            hasIllegalProof
                              ? 'border-rose-300 bg-rose-50/60'
                              : 'border-slate-200 bg-white'
                          }`}
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-slate-700">3 оси источника:</span>
                            <select
                              value={src?.materialType ?? 'adapted_text'}
                              onChange={(e) =>
                                updateTaskSourceRecord(task, {
                                  materialType: e.target.value as SourceMaterialType,
                                })
                              }
                              className="rounded border border-slate-200 bg-slate-50 px-2 py-1"
                            >
                              <option value="authentic_document">Подлинный документ</option>
                              <option value="textbook_excerpt">Фрагмент учебника</option>
                              <option value="adapted_text">Адаптированный текст</option>
                              <option value="literary_reconstruction">Учебная реконструкция</option>
                            </select>
                            <select
                              value={src?.verificationStatus ?? 'unverified'}
                              onChange={(e) =>
                                updateTaskSourceRecord(task, {
                                  verificationStatus: e.target
                                    .value as SourceVerificationStatus,
                                })
                              }
                              className="rounded border border-slate-200 bg-slate-50 px-2 py-1"
                            >
                              <option value="verified_by_teacher">Подтверждено учителем</option>
                              <option value="verified_by_grounding">Подтверждено по источнику</option>
                              <option value="unverified">Не проверено</option>
                              <option value="contradicted">Есть противоречие</option>
                            </select>
                            <select
                              value={src?.allowedUsage ?? 'motivation_only'}
                              onChange={(e) =>
                                updateTaskSourceRecord(task, {
                                  allowedUsage: e.target.value as SourceAllowedUsage,
                                })
                              }
                              className="rounded border border-slate-200 bg-slate-50 px-2 py-1"
                            >
                              <option value="factual_evidence">Доказательная база</option>
                              <option value="motivation_only">Только мотивация</option>
                              <option value="role_simulation">Ролевая симуляция</option>
                            </select>
                            <input
                              type="text"
                              value={src?.attribution ?? ''}
                              onChange={(e) =>
                                updateTaskSourceRecord(task, { attribution: e.target.value })
                              }
                              placeholder="Атрибуция (автор, документ, год)..."
                              className="flex-1 min-w-[160px] rounded border border-slate-200 px-2 py-1"
                            />
                          </div>
                          {hasIllegalProof && (
                            <p className="text-rose-700 font-semibold">
                              Критический блокер L1: учебную реконструкцию или непроверенный текст нельзя использовать как документальное доказательство. Выберите «Только мотивация / Ролевая симуляция» или замените на проверенный документ.
                            </p>
                          )}
                        </div>
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        <input
                          type="text"
                          aria-label={`Формат ответа ученика для «${task.title}»`}
                          value={task.studentResponseFormat ?? ''}
                          onChange={(e) =>
                            updateTask(task.id, { studentResponseFormat: e.target.value })
                          }
                          placeholder="Формат ответа ученика (таблица, схема, тезисы, план)..."
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 focus:border-amber-400 focus:outline-none"
                        />
                        <input
                          type="text"
                          aria-label={`Ключ или эталон ответа для «${task.title}»`}
                          value={task.answerHint}
                          onChange={(e) => updateTask(task.id, { answerHint: e.target.value })}
                          placeholder="Эталон ответа / ключ для учителя (НЕ попадает в лист ученика)..."
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600 focus:border-amber-400 focus:outline-none"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Group / Case Activity */}
          <section className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-6 sm:p-7 space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              Групповая / практическая активность (кейс или карточка)
            </h3>
            <div>
              <label htmlFor="group-title" className="block text-xs font-semibold text-slate-600 mb-1">
                Название активности
              </label>
              <input
                id="group-title"
                type="text"
                value={materials.groupActivityTitle}
                onChange={(e) => onChange({ ...materials, groupActivityTitle: e.target.value })}
                placeholder="Например: Кейс-лаборатория в малых группах"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-amber-400 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="group-desc" className="block text-xs font-semibold text-slate-600 mb-1">
                Инструкция и распределение ролей
              </label>
              <textarea
                id="group-desc"
                rows={4}
                value={materials.groupActivityDescription}
                onChange={(e) =>
                  onChange({ ...materials, groupActivityDescription: e.target.value })
                }
                placeholder="Опишите задачу, роли участников и ожидаемый продукт группы..."
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 leading-relaxed focus:border-amber-400 focus:outline-none"
              />
            </div>
          </section>

          {/* Advanced Didactic & TRIZ Tools Generator */}
          <AdvancedMaterialsPanel
            topic={draft.parameters.topic}
            stages={draft.stages}
            items={materials.advancedMaterials ?? []}
            isGeneratingType={generatingAdvancedType}
            onChange={(advancedMaterials) =>
              onChange({ ...materials, advancedMaterials })
            }
            onGenerateType={onGenerateAdvancedMaterial}
            onSendToSlide={onSendAdvancedToSlide}
          />

          {/* Glossary & Mini-Quiz Summary */}
          <section className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-6 sm:p-7 grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  Глоссарий ключевых понятий ({materials.glossary.length})
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...materials,
                      glossary: [...materials.glossary, { term: '', definition: '' }],
                    })
                  }
                  className="text-xs font-semibold text-amber-700 hover:underline cursor-pointer"
                >
                  + Термин
                </button>
              </div>
              {materials.glossary.length === 0 ? (
                <p className="text-xs text-slate-400">Термины появятся после генерации или добавления.</p>
              ) : (
                <div className="space-y-2.5">
                  {materials.glossary.map((item, idx) => (
                    <div key={`g-${idx}`} className="flex items-start gap-2">
                      <div className="flex-1 space-y-1">
                        <input
                          type="text"
                          aria-label={`Термин ${idx + 1}`}
                          value={item.term}
                          onChange={(e) => {
                            const next = [...materials.glossary];
                            next[idx] = { ...item, term: e.target.value };
                            onChange({ ...materials, glossary: next });
                          }}
                          placeholder="Понятие"
                          className="w-full rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-bold text-slate-900"
                        />
                        <input
                          type="text"
                          aria-label={`Определение термина ${idx + 1}`}
                          value={item.definition}
                          onChange={(e) => {
                            const next = [...materials.glossary];
                            next[idx] = { ...item, definition: e.target.value };
                            onChange({ ...materials, glossary: next });
                          }}
                          placeholder="Определение"
                          className="w-full rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-600"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onChange({
                            ...materials,
                            glossary: materials.glossary.filter((_, i) => i !== idx),
                          })
                        }
                        aria-label={`Удалить термин ${item.term || idx + 1}`}
                        className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-3">
              <h3 className="text-sm font-bold text-slate-900">
                Экспресс-тест с ключами ({materials.miniQuiz.length})
              </h3>
              {materials.miniQuiz.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Мини-тест для быстрого закрепления сформируется автоматически при генерации комплекта.
                </p>
              ) : (
                <div className="space-y-3">
                  {materials.miniQuiz.map((q, idx) => (
                    <div
                      key={q.id}
                      className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3 text-xs space-y-1.5"
                    >
                      <p className="font-semibold text-slate-900">
                        {idx + 1}. {q.question}
                      </p>
                      <p className="text-slate-600">Варианты: {q.options.join(' · ')}</p>
                      <p className="text-emerald-700 font-medium">Ответ: {q.correctAnswer}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          <StageExpertReviewPanel
            target="materials"
            review={draft.expertReviews?.materials ?? null}
            isStale={isExpertReviewStale(draft, 'materials')}
            isLoading={reviewingTarget === 'materials'}
            disabled={
              materials.worksheetTasks.length === 0 && !materials.groupActivityDescription.trim()
            }
            disabledHint="Добавьте задания рабочего листа или групповую активность, чтобы запустить дидактическую экспертизу."
            onRunReview={() => onRunStageReview('materials')}
            onAcceptProposal={(p) => onAcceptReviewProposal('materials', p)}
            onSetDecision={(d) => onSetReviewDecision('materials', d)}
          />
        </div>
      )}

      {/* Tab 3: Interactive Presentation Studio */}
      {activeTab === 'presentation' && (
        <PresentationEditor
          draft={draft}
          presentation={presentation}
          isGenerating={isGeneratingPresentation}
          aiError={aiError}
          onChange={onChangePresentation}
          onGenerateWithAi={onGeneratePresentation}
        />
      )}

      {/* Tab 4: Reflection & Differentiated Homework */}
      {activeTab === 'reflection' && (
        <div className="space-y-6">
          <section className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-6 sm:p-7 space-y-5">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Система рефлексии для учащихся
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Выберите готовый приём рефлексии или настройте вопросы под ваш класс.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {REFLECTION_TEMPLATES.map((tpl) => {
                const isSelected = materials.reflection.techniqueName === tpl.name;
                return (
                  <button
                    key={tpl.name}
                    type="button"
                    onClick={() =>
                      onChange({
                        ...materials,
                        reflection: {
                          ...materials.reflection,
                          techniqueName: tpl.name,
                          format: tpl.format,
                          prompts: [...tpl.prompts],
                        },
                      })
                    }
                    className={`px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-amber-400 bg-amber-50 text-amber-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-amber-300'
                    }`}
                  >
                    {tpl.name}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="refl-name" className="block text-xs font-semibold text-slate-600 mb-1">
                  Название приёма рефлексии
                </label>
                <input
                  id="refl-name"
                  type="text"
                  value={materials.reflection.techniqueName}
                  onChange={(e) =>
                    onChange({
                      ...materials,
                      reflection: { ...materials.reflection, techniqueName: e.target.value },
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-amber-400 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="refl-format" className="block text-xs font-semibold text-slate-600 mb-1">
                  Формат проведения
                </label>
                <input
                  id="refl-format"
                  type="text"
                  value={materials.reflection.format}
                  onChange={(e) =>
                    onChange({
                      ...materials,
                      reflection: { ...materials.reflection, format: e.target.value },
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-600">
                Вопросы / формулировки для учеников
              </div>
              {materials.reflection.prompts.map((prompt, idx) => (
                <input
                  key={`rp-${idx}`}
                  type="text"
                  aria-label={`Вопрос рефлексии ${idx + 1}`}
                  value={prompt}
                  onChange={(e) => {
                    const next = [...materials.reflection.prompts];
                    next[idx] = e.target.value;
                    onChange({
                      ...materials,
                      reflection: { ...materials.reflection, prompts: next },
                    });
                  }}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-800 focus:border-amber-400 focus:outline-none"
                />
              ))}
            </div>

            <div>
              <label htmlFor="refl-note" className="block text-xs font-semibold text-slate-600 mb-1">
                Методическая заметка учителю
              </label>
              <textarea
                id="refl-note"
                rows={2}
                value={materials.reflection.teacherNote}
                onChange={(e) =>
                  onChange({
                    ...materials,
                    reflection: { ...materials.reflection, teacherNote: e.target.value },
                  })
                }
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-800 focus:border-amber-400 focus:outline-none"
              />
            </div>
          </section>

          <section className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-6 sm:p-7 grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label htmlFor="hw-basic" className="block text-sm font-bold text-slate-900 mb-1.5">
                Домашнее задание (базовый уровень)
              </label>
              <textarea
                id="hw-basic"
                rows={4}
                value={materials.homeworkBasic}
                onChange={(e) => onChange({ ...materials, homeworkBasic: e.target.value })}
                placeholder="Обязательная часть на закрепление материала..."
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 leading-relaxed focus:border-amber-400 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="hw-creative" className="block text-sm font-bold text-slate-900 mb-1.5">
                Домашнее задание (творческий / повышенный уровень)
              </label>
              <textarea
                id="hw-creative"
                rows={4}
                value={materials.homeworkCreative}
                onChange={(e) => onChange({ ...materials, homeworkCreative: e.target.value })}
                placeholder="Исследовательское или проектное задание по выбору..."
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 leading-relaxed focus:border-amber-400 focus:outline-none"
              />
            </div>
          </section>
        </div>
      )}

      {/* Tab 5: Computed Alignment Matrix (Single Source of Truth by Stable IDs) */}
      {activeTab === 'alignment' && (
        <section className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-6 sm:p-7 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Link2 className="w-4 h-4 text-amber-600" />
                Матрица согласованности (вычисляется автоматически из графа ID)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Показывает трассировку каждого результата (R1..Rn) до учебных активностей, заданий рабочего листа и критериев оценивания.
              </p>
            </div>
            <span
              className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${
                graphIntegrity.errorCount > 0
                  ? 'bg-rose-50 border-rose-200 text-rose-700'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
            >
              Целостность ID: {graphIntegrity.errorCount === 0 ? 'ОК' : `${graphIntegrity.errorCount} ошибок`}
            </span>
          </div>

          {alignmentRows.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-200 rounded-xl">
              Добавьте планируемые результаты на Шаге 3, чтобы увидеть матрицу дидактических связей.
            </p>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-700">
                    <th className="p-3 font-bold">ID и результат</th>
                    <th className="p-3 font-bold">Активности (LearningActivity)</th>
                    <th className="p-3 font-bold">Доказательства / задания</th>
                    <th className="p-3 font-bold">Критерии</th>
                    <th className="p-3 font-bold">Статус</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {alignmentRows.map((row) => (
                    <tr key={row.outcomeId} className="align-top bg-white">
                      <td className="p-3">
                        <span className="font-mono font-bold text-amber-800">{row.outcomeId}</span>
                        {row.isPriority && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                            Приоритет
                          </span>
                        )}
                        <div className="text-slate-800 mt-0.5">{row.outcomeText}</div>
                      </td>
                      <td className="p-3 text-slate-700">
                        {row.activities.length > 0
                          ? row.activities.map((a) => `${a.title} (${a.minutes} мин)`).join('; ')
                          : '—'}
                      </td>
                      <td className="p-3 text-slate-700">
                        {[
                          ...row.evidences.map((e) => e.productTitle),
                          ...row.tasks.map((t) => t.title),
                        ].join('; ') || '—'}
                      </td>
                      <td className="p-3 text-slate-700">
                        {row.criteria.length > 0
                          ? row.criteria.map((c) => c.criterion).join('; ')
                          : '—'}
                      </td>
                      <td className="p-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold ${
                            row.linkStatus === 'aligned_by_id'
                              ? 'bg-emerald-100 text-emerald-800'
                              : row.linkStatus === 'partial_link'
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {row.linkStatus === 'aligned_by_id'
                            ? 'Полная связь'
                            : row.linkStatus === 'partial_link'
                            ? 'Частичная'
                            : 'Разрыв'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Tab 6: Lesson Rehearsal Simulator (4 Classroom Behavior Scenarios) */}
      {activeTab === 'rehearsal' && (
        <section className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-6 sm:p-7 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <PlayCircle className="w-4 h-4 text-amber-600" />
                Репетиция урока перед классом (4 сценария поведения)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Аура прогонит ваш сценарий через 4 реальных классных ситуации: сильный класс, трудности, скептическая дискуссия и дефицит времени — чтобы заранее подготовить наводящие вопросы и запасной ход.
              </p>
            </div>
            {onGenerateRehearsal && (
              <button
                type="button"
                disabled={isGeneratingRehearsal || draft.stages.length === 0}
                onClick={onGenerateRehearsal}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 text-xs font-bold disabled:opacity-50 cursor-pointer shrink-0"
              >
                {isGeneratingRehearsal ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                {isGeneratingRehearsal ? 'Репетируем урок...' : 'Запустить репетицию с AI'}
              </button>
            )}
          </div>

          {!draft.rehearsal ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
              Репетиция ещё не запускалась. Нажмите «Запустить репетицию с AI» (требуется хотя бы 1 этап сценария на Шаге 4).
            </div>
          ) : (
            <div className="space-y-4">
              {draft.rehearsal.timingRiskNote && (
                <div className="rounded-xl border border-amber-300 bg-amber-50/60 p-3.5 text-xs text-amber-950">
                  <strong>Риск по времени: </strong>
                  {draft.rehearsal.timingRiskNote}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {draft.rehearsal.scenarios.map((sc) => (
                  <div
                    key={sc.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 space-y-2 text-xs"
                  >
                    <div className="font-bold text-slate-900 flex items-center gap-1.5">
                      <GitBranch className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      {sc.title || SCENARIO_LABELS[sc.id] || sc.id}
                    </div>
                    <p className="text-slate-700">
                      <strong className="text-slate-900">Реакция класса: </strong>
                      {sc.studentReaction}
                    </p>
                    <p className="text-emerald-900 bg-emerald-50/60 border border-emerald-200/70 rounded-lg p-2">
                      <strong>Ход учителя: </strong>
                      {sc.teacherResponse}
                    </p>
                    {sc.guidingQuestions.length > 0 && (
                      <div className="text-slate-700">
                        <strong className="text-slate-900">Наводящие вопросы: </strong>
                        {sc.guidingQuestions.join(' · ')}
                      </div>
                    )}
                    {sc.scaffoldOrExtension && (
                      <p className="text-sky-900">
                        <strong>Опора / расширение: </strong>
                        {sc.scaffoldOrExtension}
                      </p>
                    )}
                  </div>
                ))}
              </div>

              {draft.rehearsal.commonMisconceptions.length > 0 && (
                <div className="rounded-xl border border-slate-200 p-4 text-xs space-y-1.5">
                  <div className="font-bold text-slate-900 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-sky-600" />
                    Вероятные ученические заблуждения по теме
                  </div>
                  <ul className="list-disc pl-4 text-slate-700 space-y-1">
                    {draft.rehearsal.commonMisconceptions.map((m, i) => (
                      <li key={`mis-${i}`}>{m}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
