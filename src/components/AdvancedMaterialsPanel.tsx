import { useState } from 'react';
import { Eye, EyeOff, Loader2, Plus, Presentation, Sparkles, Trash2 } from 'lucide-react';
import {
  ADVANCED_MATERIAL_CATALOG,
  createManualAdvancedMaterial,
} from '../data/pedagogicalModels';
import type {
  AdvancedMaterialItem,
  AdvancedMaterialType,
  LessonStage,
} from '../types/lesson';

interface AdvancedMaterialsPanelProps {
  topic: string;
  stages?: LessonStage[];
  items: AdvancedMaterialItem[];
  isGeneratingType: AdvancedMaterialType | null;
  onChange: (next: AdvancedMaterialItem[]) => void;
  onGenerateType: (type: AdvancedMaterialType) => void;
  onSendToSlide: (item: AdvancedMaterialItem) => void;
}

export function AdvancedMaterialsPanel({
  topic,
  stages = [],
  items,
  isGeneratingType,
  onChange,
  onGenerateType,
  onSendToSlide,
}: AdvancedMaterialsPanelProps) {
  const [selectedType, setSelectedType] = useState<AdvancedMaterialType>('role_cards_group');
  const [revealedFishboneIds, setRevealedFishboneIds] = useState<Record<string, boolean>>({});
  const selectedMeta =
    ADVANCED_MATERIAL_CATALOG.find((m) => m.type === selectedType) ??
    ADVANCED_MATERIAL_CATALOG[0];

  const handleAddManual = () => {
    const manual = createManualAdvancedMaterial(selectedType, topic);
    onChange([
      {
        ...manual,
        integrationMode: 'optional_extra',
        targetStageId: null,
      },
      ...items,
    ]);
  };

  const updateItem = (id: string, patch: Partial<AdvancedMaterialItem>) => {
    onChange(items.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const removeItem = (id: string) => {
    onChange(items.filter((it) => it.id !== id));
  };

  return (
    <section
      aria-labelledby="advanced-materials-heading"
      className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-6 sm:p-7 space-y-5"
    >
      <div>
        <h3 id="advanced-materials-heading" className="text-base font-bold text-slate-900">
          Продвинутые дидактические и ТРИЗ-инструменты
        </h3>
        <p className="text-xs text-slate-500 mt-0.5">
          Канонические форматы (Модель Фрейера 2×2, открытый Фишбоун без готового вывода, ТРИЗ-противоречие + ИКР, ролевые карточки). Каждый инструмент можно встроить в конкретный этап по ID или вынести в «Банк вне 45 мин».
        </p>
      </div>

      {/* Tool Picker Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {ADVANCED_MATERIAL_CATALOG.map((tool) => {
          const active = selectedType === tool.type;
          return (
            <button
              key={tool.type}
              type="button"
              aria-pressed={active}
              onClick={() => setSelectedType(tool.type)}
              className={`rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer ${
                active
                  ? 'border-amber-400 bg-amber-50/75 shadow-[0_0_0_1px_rgba(245,158,11,0.4)]'
                  : 'border-slate-200 bg-white hover:border-amber-300'
              }`}
            >
              <div className="text-[10px] font-semibold text-amber-800">{tool.category}</div>
              <div className="text-xs font-bold text-slate-900 mt-0.5 leading-snug">
                {tool.shortLabel}
              </div>
            </button>
          );
        })}
      </div>

      {/* Action Strip for Selected Tool */}
      <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-bold text-slate-900">{selectedMeta.label}</div>
          <p className="text-xs text-slate-500 mt-0.5">{selectedMeta.description}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleAddManual}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Шаблон вручную
          </button>
          <button
            type="button"
            disabled={isGeneratingType !== null}
            onClick={() => onGenerateType(selectedType)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-400 hover:bg-amber-500 text-slate-950 text-xs font-bold disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            {isGeneratingType === selectedType ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            {isGeneratingType === selectedType ? 'Создаём...' : 'Создать с AI'}
          </button>
        </div>
      </div>

      {/* Created Advanced Material Cards */}
      {items.length === 0 ? (
        <p className="text-xs text-slate-400 text-center py-4 border border-dashed border-slate-200 rounded-xl">
          Дополнительные инструменты пока не добавлены. Выберите формат выше и создайте его с AI или по шаблону.
        </p>
      ) : (
        <div className="space-y-4">
          {items.map((item) => {
            const typeMeta = ADVANCED_MATERIAL_CATALOG.find((m) => m.type === item.type);
            const integrationMode = item.integrationMode ?? 'in_lesson';
            const showTeacherModel = Boolean(revealedFishboneIds[item.id]);

            return (
              <div
                key={item.id}
                className="rounded-xl border border-slate-200/90 bg-slate-50/40 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                    <span className="text-[11px] font-semibold text-amber-800 bg-amber-100/80 px-2 py-0.5 rounded shrink-0">
                      {typeMeta?.shortLabel ?? item.type}
                    </span>
                    <input
                      type="text"
                      aria-label="Название дидактического инструмента"
                      value={item.title}
                      onChange={(e) => updateItem(item.id, { title: e.target.value })}
                      className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-sm font-bold text-slate-900 focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSendToSlide(item)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Presentation className="w-3.5 h-3.5" />
                      На слайд
                    </button>
                    <button
                      type="button"
                      onClick={() => removeItem(item.id)}
                      aria-label={`Удалить «${item.title}»`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Integration Mode & Stage Binding (by stable targetStageId) */}
                <div className="flex flex-wrap items-center gap-2 text-xs bg-white border border-slate-200/80 rounded-lg px-3 py-2">
                  <span className="font-semibold text-slate-600">Режим в хронометраже:</span>
                  <select
                    value={integrationMode}
                    onChange={(e) => {
                      const nextMode = e.target.value as 'in_lesson' | 'optional_extra';
                      updateItem(item.id, {
                        integrationMode: nextMode,
                        targetStageId:
                          nextMode === 'optional_extra'
                            ? null
                            : item.targetStageId ?? stages[0]?.id ?? null,
                      });
                    }}
                    className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-800"
                  >
                    <option value="in_lesson">Встроено в урок (учитывается в 45 мин)</option>
                    <option value="optional_extra">Банк на выбор учителя (вне 45 мин)</option>
                  </select>

                  {integrationMode === 'in_lesson' && (
                    <select
                      value={item.targetStageId ?? ''}
                      onChange={(e) =>
                        updateItem(item.id, { targetStageId: e.target.value || null })
                      }
                      className="flex-1 min-w-[180px] rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800"
                    >
                      <option value="">Выберите этап урока (по ID)...</option>
                      {stages.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.title} ({st.durationMinutes} мин)
                        </option>
                      ))}
                    </select>
                  )}

                  <div className="flex items-center gap-1 ml-auto">
                    <span className="text-slate-500">Оценка:</span>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={item.estimatedMinutes ?? 5}
                      onChange={(e) =>
                        updateItem(item.id, {
                          estimatedMinutes: Math.max(1, Number(e.target.value) || 5),
                        })
                      }
                      className="w-12 rounded border border-slate-200 px-1.5 py-0.5 text-center font-mono text-xs"
                    />
                    <span className="text-slate-500">мин</span>
                  </div>
                </div>

                <input
                  type="text"
                  aria-label={`Краткое описание «${item.title}»`}
                  value={item.summary}
                  onChange={(e) => updateItem(item.id, { summary: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 focus:border-amber-400 focus:outline-none"
                />

                {/* Canonical Frayer 2x2 Grid */}
                {item.type === 'frayer_model' && item.frayerQuadrants ? (
                  <div className="space-y-2">
                    <div className="text-center text-xs font-bold text-amber-900 bg-amber-50 border border-amber-200 rounded-lg py-1.5 px-3">
                      Центральное понятие: {item.frayerQuadrants.term}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                      <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-1">
                        <div className="font-bold text-slate-900">1. Определение</div>
                        <p className="text-slate-700 leading-relaxed">
                          {item.frayerQuadrants.definition}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-1">
                        <div className="font-bold text-slate-900">2. Существенные признаки</div>
                        <ul className="list-disc pl-4 text-slate-700 space-y-0.5">
                          {item.frayerQuadrants.characteristics.map((c, i) => (
                            <li key={`fc-${i}`}>{c}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="rounded-lg border border-emerald-200 bg-emerald-50/25 p-3 space-y-1">
                        <div className="font-bold text-emerald-900">3. Примеры</div>
                        <ul className="list-disc pl-4 text-slate-700 space-y-0.5">
                          {item.frayerQuadrants.examples.map((ex, i) => (
                            <li key={`fex-${i}`}>{ex}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="rounded-lg border border-rose-200 bg-rose-50/25 p-3 space-y-1">
                        <div className="font-bold text-rose-900">4. Контрпримеры (не относится)</div>
                        <ul className="list-disc pl-4 text-slate-700 space-y-0.5">
                          {item.frayerQuadrants.nonExamples.map((nx, i) => (
                            <li key={`fnx-${i}`}>{nx}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                ) : item.type === 'fishbone' && item.fishboneData ? (
                  /* Canonical Open Fishbone (student blank tail + collapsible teacher model) */
                  <div className="space-y-2.5 text-xs">
                    <div className="rounded-lg border border-sky-200 bg-sky-50/40 p-3">
                      <span className="font-bold text-sky-900">Голова (проблемный вопрос): </span>
                      <span className="text-slate-800">{item.fishboneData.problem}</span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-1">
                        <div className="font-bold text-slate-900">Верхние кости (причины)</div>
                        <ul className="list-disc pl-4 text-slate-700 space-y-0.5">
                          {item.fishboneData.causes.map((c, i) => (
                            <li key={`fbc-${i}`}>{c}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-1">
                        <div className="font-bold text-slate-900">Нижние кости (факты / доказательства)</div>
                        <ul className="list-disc pl-4 text-slate-700 space-y-0.5">
                          {item.fishboneData.facts.map((f, i) => (
                            <li key={`fbf-${i}`}>{f}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                    <div className="rounded-lg border border-dashed border-amber-300 bg-amber-50/35 p-3">
                      <div className="font-bold text-amber-900">
                        Хвост (открытое задание для самостоятельного вывода ученика):
                      </div>
                      <p className="text-slate-700 mt-0.5">{item.fishboneData.openStudentPrompt}</p>
                    </div>
                    {item.fishboneData.teacherModelConclusion && (
                      <div className="space-y-1">
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedFishboneIds((prev) => ({
                              ...prev,
                              [item.id]: !prev[item.id],
                            }))
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                        >
                          {showTeacherModel ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                          {showTeacherModel
                            ? 'Скрыть ориентир учителя (не попадает в лист ученика)'
                            : 'Показать ориентир вывода для учителя'}
                        </button>
                        {showTeacherModel && (
                          <div className="rounded-lg border border-slate-200 bg-white p-2.5 text-slate-700">
                            <strong className="text-slate-900">Ориентир учителя: </strong>
                            {item.fishboneData.teacherModelConclusion}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ) : item.type === 'triz_system_operator' && item.trizData ? (
                  /* Canonical TRIZ Contradiction + IKR + Resources */
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                    <div className="rounded-lg border border-rose-200 bg-rose-50/25 p-3">
                      <div className="font-bold text-rose-900">Противоречие</div>
                      <p className="text-slate-700 mt-1">{item.trizData.contradiction}</p>
                    </div>
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/25 p-3">
                      <div className="font-bold text-emerald-900">ИКР (Идеальный конечный результат)</div>
                      <p className="text-slate-700 mt-1">{item.trizData.ikr}</p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-white p-3">
                      <div className="font-bold text-slate-900">Ресурсы системы</div>
                      <ul className="list-disc pl-4 text-slate-700 mt-1 space-y-0.5">
                        {item.trizData.resources.map((r, i) => (
                          <li key={`tr-${i}`}>{r}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-lg border border-amber-200 bg-amber-50/30 p-3">
                      <div className="font-bold text-amber-900">Приём разрешения противоречия</div>
                      <p className="text-slate-700 mt-1">{item.trizData.resolutionPrinciple}</p>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {item.sections.map((sec, sIdx) => (
                      <div
                        key={`${item.id}-sec-${sIdx}`}
                        className="rounded-lg border border-slate-200/80 bg-white p-3 space-y-1.5"
                      >
                        <input
                          type="text"
                          aria-label={`Заголовок раздела ${sIdx + 1}`}
                          value={sec.heading}
                          onChange={(e) => {
                            const nextSecs = [...item.sections];
                            nextSecs[sIdx] = { ...sec, heading: e.target.value };
                            updateItem(item.id, { sections: nextSecs });
                          }}
                          className="w-full text-xs font-bold text-slate-900 border-b border-slate-100 pb-1 focus:border-amber-400 focus:outline-none"
                        />
                        <textarea
                          rows={3}
                          aria-label={`Пункты раздела «${sec.heading}»`}
                          value={sec.items.join('\n')}
                          onChange={(e) => {
                            const nextSecs = [...item.sections];
                            nextSecs[sIdx] = {
                              ...sec,
                              items: e.target.value.split('\n'),
                            };
                            updateItem(item.id, { sections: nextSecs });
                          }}
                          className="w-full text-xs text-slate-700 leading-relaxed focus:outline-none resize-none"
                        />
                      </div>
                    ))}
                  </div>
                )}

                {item.teacherGuide && (
                  <p className="text-[11px] text-slate-500 italic">
                    Методический совет учителю: {item.teacherGuide}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
