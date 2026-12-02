import { useState } from 'react';
import { BookmarkPlus, Check, Plus, Trash2 } from 'lucide-react';
import type { PedagogicalFinding } from '../types/lesson';

interface PersonalFindingsPanelProps {
  findingsLibrary: PedagogicalFinding[];
  selectedFindingIds: string[];
  onToggleFinding: (findingId: string) => void;
  onAddCustomFinding: (finding: Omit<PedagogicalFinding, 'id' | 'isCustom'>) => void;
  onDeleteCustomFinding: (findingId: string) => void;
}

const FILTER_TAGS = ['Все', 'ТРИЗ', 'РКМЧП', 'Сотрудничество', 'Исследование', 'Мои находки'];

export function PersonalFindingsPanel({
  findingsLibrary,
  selectedFindingIds,
  onToggleFinding,
  onAddCustomFinding,
  onDeleteCustomFinding,
}: PersonalFindingsPanelProps) {
  const [activeFilter, setActiveFilter] = useState('Все');
  const [isAdding, setIsAdding] = useState(false);

  const [name, setName] = useState('');
  const [technologyTag, setTechnologyTag] = useState('ТРИЗ');
  const [stageHint, setStageHint] = useState('Открытие нового знания');
  const [description, setDescription] = useState('');
  const [applicationCondition, setApplicationCondition] = useState('');

  const filtered = findingsLibrary.filter((item) => {
    if (activeFilter === 'Все') return true;
    if (activeFilter === 'Мои находки') return Boolean(item.isCustom);
    return item.technologyTag.toLowerCase().includes(activeFilter.toLowerCase());
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !description.trim()) return;
    onAddCustomFinding({
      name: name.trim(),
      technologyTag: technologyTag.trim() || 'Авторская',
      stageHint: stageHint.trim() || 'Этап урока',
      description: description.trim(),
      applicationCondition:
        applicationCondition.trim() || 'Применять по методическому решению учителя.',
    });
    setName('');
    setDescription('');
    setApplicationCondition('');
    setIsAdding(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            2. Персональная библиотека педагогических находок
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Включайте проверенные приёмы (ТРИЗ, РКМЧП, авторские) — Аура учтёт их описание и условия применения при генерации плана.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <span className="text-xs font-semibold text-amber-700 tabular-nums">
            В уроке: {selectedFindingIds.length}
          </span>
          <button
            type="button"
            onClick={() => setIsAdding((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <BookmarkPlus className="w-3.5 h-3.5" />
            {isAdding ? 'Скрыть форму' : 'Своя находка'}
          </button>
        </div>
      </div>

      {/* Add Custom Pedagogical Finding Form */}
      {isAdding && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 space-y-3"
        >
          <div className="text-xs font-bold text-slate-900">
            Новая авторская педагогическая находка (сохраняется в вашей библиотеке)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              required
              aria-label="Название педагогической находки"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Название приёма (напр. «Кубик Блума»)"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-amber-400 focus:outline-none"
            />
            <input
              type="text"
              aria-label="Технология или категория находки"
              value={technologyTag}
              onChange={(e) => setTechnologyTag(e.target.value)}
              placeholder="Категория (ТРИЗ, РКМЧП, Авторская)"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-amber-400 focus:outline-none"
            />
            <input
              type="text"
              aria-label="Подходящий этап урока для находки"
              value={stageHint}
              onChange={(e) => setStageHint(e.target.value)}
              placeholder="Этап (Актуализация, Рефлексия...)"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-amber-400 focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <textarea
              rows={2}
              required
              aria-label="Описание сути педагогической находки"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Механика приёма: что делает учитель и что делают ученики..."
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-amber-400 focus:outline-none"
            />
            <textarea
              rows={2}
              aria-label="Условия применения педагогической находки"
              value={applicationCondition}
              onChange={(e) => setApplicationCondition(e.target.value)}
              placeholder="Когда лучше всего срабатывает (условия применения, время, класс)..."
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-amber-400 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsAdding(false)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={!name.trim() || !description.trim()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-500 text-slate-950 text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Сохранить в библиотеку
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-1.5">
        {FILTER_TAGS.map((tag) => {
          const active = activeFilter === tag;
          return (
            <button
              key={tag}
              type="button"
              onClick={() => setActiveFilter(tag)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
              }`}
            >
              {tag}
            </button>
          );
        })}
      </div>

      {/* Findings Cards */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 p-5 text-center text-xs text-slate-500">
          В категории «{activeFilter}» пока нет находок. Нажмите «Своя находка», чтобы добавить авторский приём.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filtered.map((finding) => {
            const isSelected = selectedFindingIds.includes(finding.id);
            return (
              <div
                key={finding.id}
                className={`rounded-xl border p-3.5 transition-all flex items-start justify-between gap-2.5 ${
                  isSelected
                    ? 'border-amber-400 bg-amber-50/60 shadow-[0_0_0_1px_rgba(245,158,11,0.35)]'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <button
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onToggleFinding(finding.id)}
                  className="flex-1 text-left min-w-0 cursor-pointer focus-visible:outline-none"
                >
                  <div className="flex items-center gap-2 text-[11px] font-semibold text-amber-800">
                    <span>{finding.technologyTag}</span>
                    <span className="text-slate-300">·</span>
                    <span className="text-slate-500 font-medium">{finding.stageHint}</span>
                  </div>
                  <div className="text-sm font-bold text-slate-900 mt-0.5">{finding.name}</div>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    {finding.description}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1.5 italic">
                    Условие: {finding.applicationCondition}
                  </p>
                </button>

                <div className="flex flex-col items-center gap-2 shrink-0">
                  <button
                    type="button"
                    aria-label={
                      isSelected
                        ? `Исключить находку «${finding.name}» из урока`
                        : `Включить находку «${finding.name}» в урок`
                    }
                    onClick={() => onToggleFinding(finding.id)}
                    className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-amber-500 border-amber-500 text-white'
                        : 'border-slate-300 bg-white hover:border-amber-400'
                    }`}
                  >
                    {isSelected && <Check className="w-3.5 h-3.5 stroke-[2.75]" />}
                  </button>
                  {finding.isCustom && (
                    <button
                      type="button"
                      onClick={() => onDeleteCustomFinding(finding.id)}
                      aria-label={`Удалить авторскую находку «${finding.name}»`}
                      className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
