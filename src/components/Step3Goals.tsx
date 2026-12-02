import {
  CheckSquare,
  ClipboardCheck,
  Compass,
  Loader2,
  Lock,
  Plus,
  Sparkles,
  Star,
  Target,
  Trash2,
  Unlock,
} from 'lucide-react';
import type {
  AssessmentCriterion,
  EntryDiagnostic,
  ExpertReview,
  ExpertReviewProposal,
  FormativeCheckpoint,
  LearningEvidence,
  LearningOutcome,
  LessonConcept,
  LessonDraft,
  LessonGoals,
} from '../types/lesson';
import { ensureNormalizedOutcomes } from '../domain/lessonGraph';
import { isFieldLocked } from '../domain/lessonPatchEngine';
import { StageExpertReviewPanel } from './StageExpertReviewPanel';

interface Step3GoalsProps {
  draft?: LessonDraft;
  concept: LessonConcept;
  goals: LessonGoals;
  isGenerating: boolean;
  isGeneratingBackwardDesign?: boolean;
  aiError: string | null;
  review?: ExpertReview | null;
  isReviewStale: boolean;
  isReviewing: boolean;
  onChangeConcept: (next: LessonConcept) => void;
  onChange: (next: LessonGoals) => void;
  onToggleOutcomePriority?: (outcomeId: string) => void;
  onChangeBackwardDesign?: (patch: {
    entryDiagnostic?: EntryDiagnostic | null;
    learningEvidences?: LearningEvidence[];
    formativeCheckpoints?: FormativeCheckpoint[];
    criteria?: AssessmentCriterion[];
    learningOutcomes?: LearningOutcome[];
  }) => void;
  onToggleLock?: (fieldPath: string) => void;
  onGenerateGoals: () => void;
  onGenerateBackwardDesign?: () => void;
  onRunReview: () => void;
  onAcceptReviewProposal: (proposal: ExpertReviewProposal) => void;
  onSetReviewDecision: (decision: 'accepted' | 'keep_own') => void;
}

interface EditableListProps {
  idPrefix: string;
  title: string;
  subtitle?: string;
  items: string[];
  placeholder: string;
  onChange: (items: string[]) => void;
}

function LockButton({
  locked,
  label,
  onClick,
}: {
  locked: boolean;
  label: string;
  onClick?: () => void;
}) {
  if (!onClick) return null;
  return (
    <button
      type="button"
      onClick={onClick}
      title={
        locked
          ? `Поле «${label}» защищено от перезаписи AI (нажмите, чтобы снять замок)`
          : `Закрепить поле «${label}» от перезаписи AI`
      }
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
        locked
          ? 'bg-amber-100 border-amber-300 text-amber-900'
          : 'bg-white border-slate-200 text-slate-500 hover:text-slate-800 hover:border-slate-300'
      }`}
    >
      {locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
      <span>{locked ? 'Защищено' : 'Закрепить'}</span>
    </button>
  );
}

function EditableResultList({
  idPrefix,
  title,
  subtitle,
  items,
  placeholder,
  onChange,
}: EditableListProps) {
  const updateItem = (idx: number, val: string) => {
    const next = [...items];
    next[idx] = val;
    onChange(next);
  };

  const removeItem = (idx: number) => {
    onChange(items.filter((_, i) => i !== idx));
  };

  const addItem = () => {
    onChange([...items, '']);
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">{title}</h3>
          {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
        </div>
        <button
          type="button"
          onClick={addItem}
          className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:text-amber-800 px-2.5 py-1 rounded-lg hover:bg-amber-50 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          Добавить
        </button>
      </div>

      {items.length === 0 ? (
        <p className="text-xs text-slate-400 italic py-2">
          Пока не заполнено — нажмите «Сгенерировать цели с AI» или добавьте пункт вручную.
        </p>
      ) : (
        <div className="space-y-2">
          {items.map((item, idx) => (
            <div key={`${idPrefix}-${idx}`} className="flex items-start gap-2">
              <span className="text-xs font-mono text-slate-400 mt-2.5 w-5 text-right shrink-0 tabular-nums">
                {idx + 1}.
              </span>
              <input
                type="text"
                aria-label={`${title} — пункт ${idx + 1}`}
                value={item}
                onChange={(e) => updateItem(idx, e.target.value)}
                placeholder={placeholder}
                className="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/20"
              />
              <button
                type="button"
                onClick={() => removeItem(idx)}
                aria-label={`Удалить пункт ${idx + 1} из «${title}»`}
                className="mt-1 p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer shrink-0"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function Step3Goals({
  draft,
  concept,
  goals,
  isGenerating,
  isGeneratingBackwardDesign = false,
  aiError,
  review,
  isReviewStale,
  isReviewing,
  onChangeConcept,
  onChange,
  onToggleOutcomePriority,
  onChangeBackwardDesign,
  onToggleLock,
  onGenerateGoals,
  onGenerateBackwardDesign,
  onRunReview,
  onAcceptReviewProposal,
  onSetReviewDecision,
}: Step3GoalsProps) {
  const outcomes = draft ? ensureNormalizedOutcomes(draft) : [];
  const entryDiagnostic: EntryDiagnostic = draft?.entryDiagnostic ?? {
    id: 'ED1',
    prompt: '',
    minutes: 3,
    expectedSignals: '',
    remediationHint: '',
    outcomeIds: [],
  };
  const evidences = draft?.learningEvidences ?? [];
  const checkpoints = draft?.formativeCheckpoints ?? [];
  const criteria = draft?.materials?.criteria ?? [];

  const lockedProblem = draft ? isFieldLocked(draft, 'concept.problemQuestion') : false;
  const lockedBigIdea = draft ? isFieldLocked(draft, 'concept.bigIdea') : false;
  const lockedMainGoal = draft ? isFieldLocked(draft, 'goals.mainGoal') : false;

  const updateEntryDiagnostic = (patch: Partial<EntryDiagnostic>) => {
    onChangeBackwardDesign?.({
      entryDiagnostic: { ...entryDiagnostic, ...patch },
    });
  };

  const addEvidence = () => {
    const nextId = `E${evidences.length + 1}`;
    onChangeBackwardDesign?.({
      learningEvidences: [
        ...evidences,
        {
          id: nextId,
          productTitle: '',
          cognitiveAction: '',
          description: '',
          outcomeIds: outcomes.filter((o) => o.isPriority).slice(0, 1).map((o) => o.id),
        },
      ],
    });
  };

  const addCheckpoint = () => {
    const nextId = `CP${checkpoints.length + 1}`;
    onChangeBackwardDesign?.({
      formativeCheckpoints: [
        ...checkpoints,
        {
          id: nextId,
          checkMethod: '',
          successIndicator: '',
          adjustmentTrigger: '',
          outcomeIds: outcomes.filter((o) => o.isPriority).slice(0, 1).map((o) => o.id),
        },
      ],
    });
  };

  const addCriterion = () => {
    onChangeBackwardDesign?.({
      criteria: [
        ...criteria,
        {
          id: `crit-${Date.now()}`,
          criterion: '',
          assessedProduct: '',
          levelZero: 'Работа не выполнена / ответ не соответствует условию задания',
          levelLow: 'Частичное выполнение с опорой на шаблон',
          levelMedium: 'Верное выполнение с 1–2 неточностями',
          levelHigh: 'Полное аргументированное выполнение с опорой на факты',
          maxPoints: 3,
          outcomeIds: outcomes.filter((o) => o.isPriority).slice(0, 1).map((o) => o.id),
        },
      ],
    });
  };

  return (
    <div className="space-y-6">
      {/* AI Generation Callout Strip */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Концепция урока (UbD), цели, доказательства и критерии оценивания
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            В логике обратного дизайна сначала утверждаем смысловое ядро, приоритетные результаты, входную диагностику, доказательства обучения и критерии — до построения сценария.
          </p>
        </div>
        <button
          type="button"
          disabled={isGenerating}
          onClick={onGenerateGoals}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-semibold text-sm shadow-sm disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          {isGenerating ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Sparkles className="w-4 h-4" />
          )}
          {isGenerating ? 'Генерация целей...' : 'Сгенерировать концепцию и цели с AI'}
        </button>
      </div>

      {aiError && (
        <div role="alert" className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-800">
          {aiError}
        </div>
      )}

      {/* Understanding by Design (UbD) Lesson Concept */}
      <section
        aria-labelledby="ubd-concept-heading"
        className="bg-white rounded-2xl border border-amber-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-6 sm:p-7 space-y-5"
      >
        <div className="flex items-start gap-2.5">
          <span className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 mt-0.5">
            <Compass className="w-4 h-4" />
          </span>
          <div>
            <h3 id="ubd-concept-heading" className="text-base font-bold text-slate-900">
              Концепция урока (Understanding by Design)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Смысловая драматургия, которая связывает тему, проблемный вопрос и воспитательную сверхзадачу. Закреплённые замком формулировки не перезаписываются AI.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="ubd-metaphor" className="block text-xs font-bold text-slate-700 mb-1.5">
              Метафора / образ урока
            </label>
            <textarea
              id="ubd-metaphor"
              rows={2}
              value={concept.lessonMetaphor}
              onChange={(e) => onChangeConcept({ ...concept, lessonMetaphor: e.target.value })}
              placeholder="Например: «Россия на стапелях»: перестройка корабля во время шторма"
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/20 resize-y"
            />
          </div>
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label htmlFor="ubd-question" className="block text-xs font-bold text-slate-700">
                Главный проблемный вопрос
              </label>
              <LockButton
                locked={lockedProblem}
                label="Проблемный вопрос"
                onClick={onToggleLock ? () => onToggleLock('concept.problemQuestion') : undefined}
              />
            </div>
            <textarea
              id="ubd-question"
              rows={2}
              value={concept.problemQuestion}
              onChange={(e) => onChangeConcept({ ...concept, problemQuestion: e.target.value })}
              placeholder="Открытый вопрос без односложного ответа..."
              className={`w-full rounded-xl border px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/20 resize-y ${
                lockedProblem ? 'border-amber-300 bg-amber-50/25' : 'border-slate-200 bg-white'
              }`}
            />
          </div>
          <div>
            <label htmlFor="ubd-conflict" className="block text-xs font-bold text-slate-700 mb-1.5">
              Ключевое противоречие
            </label>
            <textarea
              id="ubd-conflict"
              rows={3}
              value={concept.mainConflict}
              onChange={(e) => onChangeConcept({ ...concept, mainConflict: e.target.value })}
              placeholder="Столкновение позиций, фактов или ценностей..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/20 resize-y"
            />
          </div>
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label htmlFor="ubd-big-idea" className="block text-xs font-bold text-slate-700">
                Большая идея (что останется после урока)
              </label>
              <LockButton
                locked={lockedBigIdea}
                label="Большая идея"
                onClick={onToggleLock ? () => onToggleLock('concept.bigIdea') : undefined}
              />
            </div>
            <textarea
              id="ubd-big-idea"
              rows={3}
              value={concept.bigIdea}
              onChange={(e) => onChangeConcept({ ...concept, bigIdea: e.target.value })}
              placeholder="Глубокий переносимый вывод, выходящий за рамки параграфа..."
              className={`w-full rounded-xl border px-3.5 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/20 resize-y ${
                lockedBigIdea ? 'border-amber-300 bg-amber-50/25' : 'border-slate-200 bg-white'
              }`}
            />
          </div>
        </div>
      </section>

      {/* Main Goal & Tasks */}
      <section className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-6 sm:p-7 space-y-5">
        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <label htmlFor="main-goal" className="block text-sm font-bold text-slate-900">
              Главная цель урока (SMART) <span className="text-rose-500">*</span>
            </label>
            <LockButton
              locked={lockedMainGoal}
              label="Главная цель"
              onClick={onToggleLock ? () => onToggleLock('goals.mainGoal') : undefined}
            />
          </div>
          <textarea
            id="main-goal"
            rows={3}
            value={goals.mainGoal}
            onChange={(e) => onChange({ ...goals, mainGoal: e.target.value })}
            placeholder="К концу урока учащиеся смогут..."
            className={`w-full rounded-xl border px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/20 ${
              lockedMainGoal ? 'border-amber-300 bg-amber-50/25' : 'border-slate-200 bg-white'
            }`}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
          <div>
            <label htmlFor="task-edu" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Образовательная задача
            </label>
            <textarea
              id="task-edu"
              rows={3}
              value={goals.educationalTask}
              onChange={(e) => onChange({ ...goals, educationalTask: e.target.value })}
              placeholder="Сформировать знания о..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm text-slate-800 focus:border-amber-400 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="task-dev" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Развивающая задача
            </label>
            <textarea
              id="task-dev"
              rows={3}
              value={goals.developmentalTask}
              onChange={(e) => onChange({ ...goals, developmentalTask: e.target.value })}
              placeholder="Развить умения анализировать..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm text-slate-800 focus:border-amber-400 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="task-upb" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Воспитательная задача
            </label>
            <textarea
              id="task-upb"
              rows={3}
              value={goals.upbringingTask}
              onChange={(e) => onChange({ ...goals, upbringingTask: e.target.value })}
              placeholder="Воспитать уважение и ценностное отношение к..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm text-slate-800 focus:border-amber-400 focus:outline-none"
            />
          </div>
        </div>
      </section>

      {/* FGOS Results Matrix + Priority Outcome Selector */}
      <section className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-6 sm:p-7 space-y-6">
        {outcomes.length > 0 && onToggleOutcomePriority && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <Target className="w-4 h-4 text-amber-600" />
                Приоритетные результаты урока (R1..R{outcomes.length}) — отмечайте 3–5 ключевых
              </div>
              <span className="text-xs font-mono font-semibold text-amber-800 tabular-nums">
                Приоритетных: {outcomes.filter((o) => o.isPriority).length} из {outcomes.length}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {outcomes.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => onToggleOutcomePriority(o.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs transition-colors cursor-pointer text-left ${
                    o.isPriority
                      ? 'border-amber-400 bg-amber-50 text-amber-950 font-semibold'
                      : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300'
                  }`}
                >
                  <Star
                    className={`w-3 h-3 shrink-0 ${
                      o.isPriority ? 'text-amber-500 fill-amber-400' : 'text-slate-300'
                    }`}
                  />
                  <span className="font-mono text-[11px] font-bold">{o.id}</span>
                  <span className="truncate max-w-[240px]">{o.text}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <EditableResultList
          idPrefix="subject-res"
          title="Предметные результаты"
          subtitle="Конкретные знания, умения и навыки по предмету"
          items={goals.subjectResults}
          placeholder="Например: объясняют причины и последствия..."
          onChange={(subjectResults) => onChange({ ...goals, subjectResults })}
        />

        <hr className="border-slate-100" />

        <div className="space-y-5">
          <div>
            <h3 className="text-base font-bold text-slate-900">Метапредметные результаты (УУД)</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Универсальные учебные действия по обновлённому ФГОС
            </p>
          </div>
          <EditableResultList
            idPrefix="cog-uud"
            title="Познавательные УУД"
            items={goals.cognitiveUud}
            placeholder="Анализируют источники, выявляют закономерности..."
            onChange={(cognitiveUud) => onChange({ ...goals, cognitiveUud })}
          />
          <EditableResultList
            idPrefix="reg-uud"
            title="Регулятивные УУД"
            items={goals.regulatoryUud}
            placeholder="Ставят учебную цель, контролируют время и результат..."
            onChange={(regulatoryUud) => onChange({ ...goals, regulatoryUud })}
          />
          <EditableResultList
            idPrefix="comm-uud"
            title="Коммуникативные УУД"
            items={goals.communicativeUud}
            placeholder="Аргументируют позицию, работают в паре и группе..."
            onChange={(communicativeUud) => onChange({ ...goals, communicativeUud })}
          />
        </div>

        <hr className="border-slate-100" />

        <EditableResultList
          idPrefix="pers-res"
          title="Личностные результаты"
          subtitle="Ценностные ориентации, гражданская позиция и мотивация к обучению"
          items={goals.personalResults}
          placeholder="Осознают личную ответственность и ценность..."
          onChange={(personalResults) => onChange({ ...goals, personalResults })}
        />
      </section>

      {/* Extended Backward Design BEFORE Scenario (Clarification #5) */}
      {onChangeBackwardDesign && (
        <section
          aria-labelledby="backward-design-heading"
          className="bg-white rounded-2xl border border-emerald-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-6 sm:p-7 space-y-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <span className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 mt-0.5">
                <ClipboardCheck className="w-4 h-4" />
              </span>
              <div>
                <h3 id="backward-design-heading" className="text-base font-bold text-slate-900">
                  Обратный дизайн: диагностика, доказательства обучения и критерии (до сценария)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Сначала определяем, как мы проверим исходный уровень, какой продукт создаст ученик, по каким критериям (включая 0 баллов) его оценим и где сделаем формирующие чекпоинты.
                </p>
              </div>
            </div>
            {onGenerateBackwardDesign && (
              <button
                type="button"
                disabled={isGeneratingBackwardDesign || !goals.mainGoal.trim()}
                onClick={onGenerateBackwardDesign}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer shrink-0"
              >
                {isGeneratingBackwardDesign ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                Спроектировать обратный дизайн с AI
              </button>
            )}
          </div>

          {/* 1. Entry Diagnostic */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-slate-900">
                1. Входная диагностика (на старте урока)
              </h4>
              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-slate-500">Время (мин):</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={entryDiagnostic.minutes}
                  onChange={(e) =>
                    updateEntryDiagnostic({
                      minutes: Math.max(1, Math.min(10, Number(e.target.value) || 2)),
                    })
                  }
                  className="w-14 rounded-lg border border-slate-200 bg-white px-2 py-1 text-center font-mono text-xs"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <textarea
                rows={2}
                value={entryDiagnostic.prompt}
                onChange={(e) => updateEntryDiagnostic({ prompt: e.target.value })}
                placeholder="Диагностический вопрос / мини-проба (2–3 мин)..."
                className="rounded-lg border border-slate-200 bg-white px-3 py-2"
              />
              <textarea
                rows={2}
                value={entryDiagnostic.expectedSignals}
                onChange={(e) => updateEntryDiagnostic({ expectedSignals: e.target.value })}
                placeholder="Сигналы понимания / типичный пробел..."
                className="rounded-lg border border-slate-200 bg-white px-3 py-2"
              />
              <textarea
                rows={2}
                value={entryDiagnostic.remediationHint}
                onChange={(e) => updateEntryDiagnostic({ remediationHint: e.target.value })}
                placeholder="Коррекция, если класс не справился..."
                className="rounded-lg border border-slate-200 bg-white px-3 py-2"
              />
            </div>
          </div>

          {/* 2. Learning Evidences & Formative Checkpoints */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Evidences */}
            <div className="rounded-xl border border-slate-200 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-slate-900">
                  2. Доказательства обучения (E1..E{Math.max(1, evidences.length)})
                </h4>
                <button
                  type="button"
                  onClick={addEvidence}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:bg-amber-50 px-2 py-1 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Доказательство
                </button>
              </div>
              {evidences.length === 0 ? (
                <p className="text-xs text-slate-400 italic">
                  Не заданы — нажмите «Спроектировать обратный дизайн с AI» или добавьте вручную.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {evidences.map((ev, idx) => (
                    <div
                      key={ev.id}
                      className="rounded-lg border border-slate-200 bg-slate-50/40 p-2.5 space-y-2 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-emerald-700">{ev.id}</span>
                        <input
                          type="text"
                          value={ev.productTitle}
                          onChange={(e) => {
                            const next = [...evidences];
                            next[idx] = { ...ev, productTitle: e.target.value };
                            onChangeBackwardDesign({ learningEvidences: next });
                          }}
                          placeholder="Наблюдаемый продукт ученика..."
                          className="flex-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            onChangeBackwardDesign({
                              learningEvidences: evidences.filter((x) => x.id !== ev.id),
                            })
                          }
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                          aria-label="Удалить доказательство"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={ev.description}
                        onChange={(e) => {
                          const next = [...evidences];
                          next[idx] = { ...ev, description: e.target.value };
                          onChangeBackwardDesign({ learningEvidences: next });
                        }}
                        placeholder="Как именно этот продукт доказывает достижение результата..."
                        className="w-full rounded border border-slate-200 bg-white px-2.5 py-1 text-xs"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Formative Checkpoints */}
            <div className="rounded-xl border border-slate-200 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-slate-900">
                  3. Промежуточные формирующие чекпоинты (CP1..CP{Math.max(1, checkpoints.length)})
                </h4>
                <button
                  type="button"
                  onClick={addCheckpoint}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:bg-amber-50 px-2 py-1 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Чекпоинт
                </button>
              </div>
              {checkpoints.length === 0 ? (
                <p className="text-xs text-slate-400 italic">
                  Добавьте 1–2 быстрые точки проверки понимания по ходу урока.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {checkpoints.map((cp, idx) => (
                    <div
                      key={cp.id}
                      className="rounded-lg border border-slate-200 bg-slate-50/40 p-2.5 space-y-2 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-sky-700">{cp.id}</span>
                        <input
                          type="text"
                          value={cp.checkMethod}
                          onChange={(e) => {
                            const next = [...checkpoints];
                            next[idx] = { ...cp, checkMethod: e.target.value };
                            onChangeBackwardDesign({ formativeCheckpoints: next });
                          }}
                          placeholder="Способ быстрой проверки (сигнал, мини-вопрос)..."
                          className="flex-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            onChangeBackwardDesign({
                              formativeCheckpoints: checkpoints.filter((x) => x.id !== cp.id),
                            })
                          }
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                          aria-label="Удалить чекпоинт"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={cp.successIndicator}
                        onChange={(e) => {
                          const next = [...checkpoints];
                          next[idx] = { ...cp, successIndicator: e.target.value };
                          onChangeBackwardDesign({ formativeCheckpoints: next });
                        }}
                        placeholder="Признак понимания у класса..."
                        className="w-full rounded border border-slate-200 bg-white px-2.5 py-1 text-xs"
                      />
                      <input
                        type="text"
                        value={cp.adjustmentTrigger}
                        onChange={(e) => {
                          const next = [...checkpoints];
                          next[idx] = { ...cp, adjustmentTrigger: e.target.value };
                          onChangeBackwardDesign({ formativeCheckpoints: next });
                        }}
                        placeholder="Если класс ошибается — какое ветвление запускаем..."
                        className="w-full rounded border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-600"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 4. Criteria Preview/Editor with 0-point descriptor & assessedProduct */}
          <div className="rounded-xl border border-slate-200 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <CheckSquare className="w-4 h-4 text-emerald-600" />
                4. Критерии оценивания (объект оценивания + обязательный дескриптор 0 баллов)
              </h4>
              <button
                type="button"
                onClick={addCriterion}
                className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:bg-amber-50 px-2.5 py-1 rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Добавить критерий
              </button>
            </div>
            {criteria.length === 0 ? (
              <p className="text-xs text-slate-400 italic">
                Критерии ещё не заданы — нажмите «Спроектировать обратный дизайн с AI» выше или добавьте вручную (они также синхронизируются с Шагом 5).
              </p>
            ) : (
              <div className="space-y-2.5">
                {criteria.map((c, idx) => (
                  <div
                    key={c.id}
                    className="rounded-lg border border-slate-200 bg-slate-50/40 p-3 space-y-2 text-xs"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <input
                        type="text"
                        value={c.criterion}
                        onChange={(e) => {
                          const next = [...criteria];
                          next[idx] = { ...c, criterion: e.target.value };
                          onChangeBackwardDesign({ criteria: next });
                        }}
                        placeholder="Критерий оценивания..."
                        className="sm:col-span-5 rounded border border-slate-200 bg-white px-2.5 py-1.5 font-semibold"
                      />
                      <input
                        type="text"
                        value={c.assessedProduct ?? ''}
                        onChange={(e) => {
                          const next = [...criteria];
                          next[idx] = { ...c, assessedProduct: e.target.value };
                          onChangeBackwardDesign({ criteria: next });
                        }}
                        placeholder="Объект оценивания (таблица, аргумент, задача)..."
                        className="sm:col-span-5 rounded border border-slate-200 bg-white px-2.5 py-1.5"
                      />
                      <div className="sm:col-span-2 flex items-center gap-1.5">
                        <input
                          type="number"
                          min={1}
                          max={10}
                          value={c.maxPoints}
                          onChange={(e) => {
                            const next = [...criteria];
                            next[idx] = {
                              ...c,
                              maxPoints: Math.max(1, Number(e.target.value) || 1),
                            };
                            onChangeBackwardDesign({ criteria: next });
                          }}
                          className="w-14 rounded border border-slate-200 bg-white px-2 py-1.5 text-center font-mono"
                        />
                        <span className="text-slate-500">б.</span>
                        <button
                          type="button"
                          onClick={() =>
                            onChangeBackwardDesign({
                              criteria: criteria.filter((x) => x.id !== c.id),
                            })
                          }
                          className="ml-auto p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                          aria-label="Удалить критерий"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                      <input
                        type="text"
                        value={c.levelZero ?? ''}
                        onChange={(e) => {
                          const next = [...criteria];
                          next[idx] = { ...c, levelZero: e.target.value };
                          onChangeBackwardDesign({ criteria: next });
                        }}
                        placeholder="0 баллов (не выполнено)..."
                        className="rounded border border-rose-200 bg-rose-50/30 px-2.5 py-1.5 text-[11px]"
                      />
                      <input
                        type="text"
                        value={c.levelLow}
                        onChange={(e) => {
                          const next = [...criteria];
                          next[idx] = { ...c, levelLow: e.target.value };
                          onChangeBackwardDesign({ criteria: next });
                        }}
                        placeholder="Базовый уровень (1 б.)..."
                        className="rounded border border-slate-200 bg-white px-2.5 py-1.5 text-[11px]"
                      />
                      <input
                        type="text"
                        value={c.levelMedium}
                        onChange={(e) => {
                          const next = [...criteria];
                          next[idx] = { ...c, levelMedium: e.target.value };
                          onChangeBackwardDesign({ criteria: next });
                        }}
                        placeholder="Повышенный уровень (2 б.)..."
                        className="rounded border border-slate-200 bg-white px-2.5 py-1.5 text-[11px]"
                      />
                      <input
                        type="text"
                        value={c.levelHigh}
                        onChange={(e) => {
                          const next = [...criteria];
                          next[idx] = { ...c, levelHigh: e.target.value };
                          onChangeBackwardDesign({ criteria: next });
                        }}
                        placeholder="Высокий уровень (макс.)..."
                        className="rounded border border-emerald-200 bg-emerald-50/30 px-2.5 py-1.5 text-[11px]"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      <StageExpertReviewPanel
        target="goals"
        review={review}
        isStale={isReviewStale}
        isLoading={isReviewing}
        disabled={!goals.mainGoal.trim()}
        disabledHint="Заполните главную цель урока, чтобы запустить экспертизу целеполагания."
        onRunReview={onRunReview}
        onAcceptProposal={onAcceptReviewProposal}
        onSetDecision={onSetReviewDecision}
      />
    </div>
  );
}
