import { useMemo, useState } from 'react';
import { AlertTriangle, Check, Compass, Layers, Loader2, Search, Sparkles } from 'lucide-react';
import {
  COMMUNICATION_TONES,
  CREDO_PRESETS,
  KEY_FOCUSES,
  PEDAGOGICAL_STYLES,
  PEDAGOGICAL_TECHNOLOGIES,
  SUBJECTS,
} from '../data/catalogs';
import {
  getPrimaryTechnologyById,
  PRIMARY_TECHNOLOGY_MODELS,
} from '../data/pedagogicalModels';
import { checkTechnologyCompatibility } from '../data/pedagogicalSkills';
import type {
  AgentConfig,
  CollaborationModeId,
  CommunicationToneId,
  KeyFocusId,
  MentorshipChallengeLevel,
  PedagogicalStyleId,
  PrimaryTechnologyId,
  TechnologyRecommendation,
} from '../types/lesson';
import { filterSubjects } from '../utils/lessonLogic';
import { IconResolver } from './IconResolver';

interface Step1SubjectAgentProps {
  subject: string;
  agent: AgentConfig;
  primaryTechnologyId: PrimaryTechnologyId;
  technologies: string[];
  techRecommendation?: TechnologyRecommendation | null;
  isRecommendingTech?: boolean;
  onSelectSubject: (subject: string) => void;
  onChangeAgent: (next: AgentConfig) => void;
  onSelectPrimaryTechnology: (techId: PrimaryTechnologyId) => void;
  onToggleTechnology: (techId: string) => void;
  onRecommendTechnologies?: () => void;
  onApplyTechRecommendation?: (rec: TechnologyRecommendation) => void;
}

const COLLAB_MODES: { id: CollaborationModeId; title: string; desc: string }[] = [
  { id: 'fast', title: 'Быстрое проектирование', desc: 'Оперативный каркас урока без лишних пауз.' },
  { id: 'co_design', title: 'Совместное проектирование', desc: 'Диалог с альтернативами, обоснованиями и точечными патчами.' },
  { id: 'expert_review', title: 'Методическая экспертиза', desc: 'Полная верификация фактов, проверка открытости и репетиция.' },
];

const CHALLENGE_LEVELS: { id: MentorshipChallengeLevel; title: string; desc: string }[] = [
  { id: 'assistant', title: 'Помощник', desc: 'Бережно дополняет замысел.' },
  { id: 'mentor', title: 'Наставник', desc: 'Мягко указывает на риски.' },
  { id: 'critical_partner', title: 'Критический партнёр', desc: 'Спорит по делу и ищет слабые звенья.' },
  { id: 'co_researcher', title: 'Соисследователь', desc: 'Ищет нестандартные ходы и дидактические парадоксы.' },
];

export function Step1SubjectAgent({
  subject,
  agent,
  primaryTechnologyId,
  technologies,
  techRecommendation,
  isRecommendingTech = false,
  onSelectSubject,
  onChangeAgent,
  onSelectPrimaryTechnology,
  onToggleTechnology,
  onRecommendTechnologies,
  onApplyTechRecommendation,
}: Step1SubjectAgentProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const filteredSubjects = filterSubjects(searchQuery, SUBJECTS);
  const selectedPrimaryModel = getPrimaryTechnologyById(primaryTechnologyId);
  const compatibility = useMemo(
    () => checkTechnologyCompatibility(primaryTechnologyId, technologies),
    [primaryTechnologyId, technologies]
  );

  const updateStyle = (style: PedagogicalStyleId) => onChangeAgent({ ...agent, style });
  const updateTone = (tone: CommunicationToneId) => onChangeAgent({ ...agent, tone });
  const updateFocus = (focus: KeyFocusId) => onChangeAgent({ ...agent, focus });
  const activeCollabMode: CollaborationMode = agent.collaborationMode ?? 'co_design';
  const activeChallengeLevel: AuraChallengeLevel = agent.challengeLevel ?? 'mentor';

  return (
    <div className="space-y-8">
      {/* Section 1: Subject Selection */}
      <section
        aria-labelledby="step1-subject-heading"
        className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-6 sm:p-7"
      >
        <div className="flex items-start gap-3 mb-5">
          <span className="text-xl font-extrabold text-amber-500 tabular-nums leading-none mt-0.5">
            1
          </span>
          <div>
            <h2 id="step1-subject-heading" className="text-lg font-bold text-slate-900">
              Выберите предмет
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              Это определит основную область знаний и дидактический аппарат урока.
            </p>
          </div>
        </div>

        <div className="relative mb-5">
          <label htmlFor="subject-search" className="sr-only">
            Поиск по предметам
          </label>
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            id="subject-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Поиск по предметам..."
            className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/20 transition-colors"
          />
        </div>

        {filteredSubjects.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
            По запросу «{searchQuery}» предмет не найден. Попробуйте другое название.
          </div>
        ) : (
          <div
            role="radiogroup"
            aria-label="Учебные предметы"
            className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3"
          >
            {filteredSubjects.map((item) => {
              const isSelected = subject === item.name;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => onSelectSubject(item.name)}
                  className={`group flex flex-col items-center justify-center gap-2.5 px-3 py-4 rounded-xl border text-center transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                    isSelected
                      ? 'border-amber-400 bg-amber-50/70 shadow-[0_0_0_1px_rgba(245,158,11,0.5)]'
                      : 'border-slate-200/90 bg-white hover:border-amber-300 hover:bg-slate-50/60'
                  }`}
                >
                  <span
                    className={`w-10 h-10 rounded-xl flex items-center justify-center transition-transform duration-150 group-hover:scale-105 ${item.accentColor}`}
                  >
                    <IconResolver name={item.iconName} className="w-5 h-5" />
                  </span>
                  <span className="text-xs sm:text-[13px] font-semibold text-slate-800 leading-snug">
                    {item.name}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 2: AI Agent Configurator */}
      <section
        aria-labelledby="step1-agent-heading"
        className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-6 sm:p-7 space-y-7"
      >
        <div className="flex items-start gap-3">
          <span className="text-xl font-extrabold text-amber-500 tabular-nums leading-none mt-0.5">
            2
          </span>
          <div>
            <h2 id="step1-agent-heading" className="text-lg font-bold text-slate-900">
              Конструктор AI-агента
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              Настройте педагогическую философию, тон и фокус вашего интеллектуального партнёра «Аура».
            </p>
          </div>
        </div>

        {/* Pedagogical Style */}
        <div>
          <h3 className="text-sm font-bold text-slate-900">Педагогический стиль</h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-3">
            Определяет общую философию и подход AI к проектированию обучения.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3" role="radiogroup" aria-label="Педагогический стиль">
            {PEDAGOGICAL_STYLES.map((opt) => {
              const selected = agent.style === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => updateStyle(opt.id)}
                  className={`flex items-start gap-3.5 p-4 rounded-xl border text-left transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                    selected
                      ? 'border-amber-400 bg-amber-50/75 shadow-[0_0_0_1px_rgba(245,158,11,0.45)]'
                      : 'border-slate-200/90 bg-white hover:border-amber-300'
                  }`}
                >
                  <span
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      selected ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <IconResolver name={opt.iconName} className="w-5 h-5" />
                  </span>
                  <div>
                    <div className="text-sm font-bold text-slate-900">{opt.title}</div>
                    <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{opt.description}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <hr className="border-slate-100" />

        {/* Communication Tone */}
        <div>
          <h3 className="text-sm font-bold text-slate-900">Тон коммуникации</h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-3">
            Влияет на то, как AI будет общаться и формулировать идеи в карте урока.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3" role="radiogroup" aria-label="Тон коммуникации">
            {COMMUNICATION_TONES.map((opt) => {
              const selected = agent.tone === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => updateTone(opt.id)}
                  className={`flex items-start gap-3.5 p-4 rounded-xl border text-left transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                    selected
                      ? 'border-amber-400 bg-amber-50/75 shadow-[0_0_0_1px_rgba(245,158,11,0.45)]'
                      : 'border-slate-200/90 bg-white hover:border-amber-300'
                  }`}
                >
                  <span
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      selected ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <IconResolver name={opt.iconName} className="w-5 h-5" />
                  </span>
                  <div>
                    <div className="text-sm font-bold text-slate-900">{opt.title}</div>
                    <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{opt.description}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <hr className="border-slate-100" />

        {/* Key Focus */}
        <div>
          <h3 className="text-sm font-bold text-slate-900">Ключевой фокус</h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-3">
            Приоритет, который AI будет учитывать при создании активностей и заданий.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3" role="radiogroup" aria-label="Ключевой фокус">
            {KEY_FOCUSES.map((opt) => {
              const selected = agent.focus === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => updateFocus(opt.id)}
                  className={`flex items-start gap-3.5 p-4 rounded-xl border text-left transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                    selected
                      ? 'border-amber-400 bg-amber-50/75 shadow-[0_0_0_1px_rgba(245,158,11,0.45)]'
                      : 'border-slate-200/90 bg-white hover:border-amber-300'
                  }`}
                >
                  <span
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      selected ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <IconResolver name={opt.iconName} className="w-5 h-5" />
                  </span>
                  <div>
                    <div className="text-sm font-bold text-slate-900">{opt.title}</div>
                    <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{opt.description}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <hr className="border-slate-100" />

        {/* Teacher Credo */}
        <div>
          <label htmlFor="teacher-credo" className="block text-sm font-bold text-slate-900">
            Педагогическое кредо
          </label>
          <p className="text-xs text-slate-500 mt-0.5 mb-2.5">
            Личный принцип учителя — Аура учтёт его в сверхзадаче, формулировках и рефлексии.
          </p>
          <input
            id="teacher-credo"
            type="text"
            value={agent.credo}
            onChange={(e) => onChangeAgent({ ...agent, credo: e.target.value })}
            placeholder="Например: Ученик — активный участник открытия, а не пассивный слушатель"
            className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/20 transition-colors"
          />
          <div className="mt-2.5 flex flex-wrap gap-2">
            {CREDO_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => onChangeAgent({ ...agent, credo: preset })}
                className="text-xs text-slate-600 hover:text-amber-900 bg-slate-50 hover:bg-amber-50 border border-slate-200 hover:border-amber-300 rounded-lg px-2.5 py-1 transition-colors cursor-pointer text-left"
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <hr className="border-slate-100" />

        {/* Collaboration Mode & Challenge Level */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Режим взаимодействия</h3>
            <p className="text-xs text-slate-500 mt-0.5 mb-2.5">
              Определяет глубину диалога и пошаговых правок с Аурой.
            </p>
            <div className="space-y-2" role="radiogroup" aria-label="Режим взаимодействия">
              {COLLAB_MODES.map((m) => {
                const selected = activeCollabMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => onChangeAgent({ ...agent, collaborationMode: m.id })}
                    className={`w-full text-left px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                      selected
                        ? 'border-amber-400 bg-amber-50/75 shadow-[0_0_0_1px_rgba(245,158,11,0.45)]'
                        : 'border-slate-200/90 bg-white hover:border-amber-300'
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-900">{m.title}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{m.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <h3 className="text-sm font-bold text-slate-900">Уровень методического вызова</h3>
            <p className="text-xs text-slate-500 mt-0.5 mb-2.5">
              Насколько настойчиво Аура будет проверять слабые звенья и предлагать альтернативы.
            </p>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Уровень вызова Ауры">
              {CHALLENGE_LEVELS.map((lvl) => {
                const selected = activeChallengeLevel === lvl.id;
                return (
                  <button
                    key={lvl.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => onChangeAgent({ ...agent, challengeLevel: lvl.id })}
                    className={`text-left px-3 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                      selected
                        ? 'border-amber-400 bg-amber-50/75 shadow-[0_0_0_1px_rgba(245,158,11,0.45)]'
                        : 'border-slate-200/90 bg-white hover:border-amber-300'
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-900">{lvl.title}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">{lvl.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: Primary Technology (Stage Structure) + Supporting Technologies */}
      <section
        aria-labelledby="step1-tech-heading"
        className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-6 sm:p-7 space-y-7"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="text-xl font-extrabold text-amber-500 tabular-nums leading-none mt-0.5">
              3
            </span>
            <div>
              <h2 id="step1-tech-heading" className="text-lg font-bold text-slate-900">
                Ведущая технология и дополнительные приёмы
              </h2>
              <p className="text-sm text-slate-500 mt-0.5">
                Ведущая технология задаёт каноническую структуру этапов урока; дополнительные обогащают урок приёмами.
              </p>
            </div>
          </div>
          {onRecommendTechnologies && (
            <button
              type="button"
              disabled={isRecommendingTech || !subject}
              onClick={onRecommendTechnologies}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-900 text-xs font-bold disabled:opacity-50 transition-colors cursor-pointer shrink-0"
            >
              {isRecommendingTech ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Compass className="w-3.5 h-3.5" />
              )}
              Подобрать технологии с Аурой
            </button>
          )}
        </div>

        {/* AI Technology Recommendation Card */}
        {techRecommendation && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-emerald-900 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-emerald-600" />
                Рекомендация Ауры по методической связке
              </div>
              {onApplyTechRecommendation && (
                <button
                  type="button"
                  onClick={() => onApplyTechRecommendation(techRecommendation)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  Применить связку
                </button>
              )}
            </div>
            <div className="text-slate-800">
              <strong>Ведущая модель: </strong>
              {getPrimaryTechnologyById(techRecommendation.recommendedPrimaryId).name}
              {techRecommendation.recommendedSupportingIds.length > 0 && (
                <>
                  {' · '}
                  <strong>Дополнительные: </strong>
                  {techRecommendation.recommendedSupportingIds
                    .map(
                      (id: string) =>
                        PEDAGOGICAL_TECHNOLOGIES.find((t) => t.id === id)?.name ?? id
                    )
                    .join(', ')}
                </>
              )}
            </div>
            {techRecommendation.rationale && (
              <p className="text-slate-700 leading-relaxed">{techRecommendation.rationale}</p>
            )}
            {techRecommendation.excludedWithReason.length > 0 && (
              <div className="pt-1 border-t border-emerald-200/70 space-y-1">
                <div className="font-semibold text-slate-700">Почему исключены другие:</div>
                <ul className="list-disc pl-4 text-slate-600 space-y-0.5">
                  {techRecommendation.excludedWithReason.map((ex, i) => (
                    <li key={`excl-${i}`}>
                      <strong>{ex.technologyName}:</strong> {ex.reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* Live Compatibility & Overload Alerts */}
        {(compatibility.conflicts.length > 0 || compatibility.overloadWarning) && (
          <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-4 space-y-1.5 text-xs text-amber-950">
            <div className="font-bold flex items-center gap-1.5 text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              Проверка методической совместимости технологий
            </div>
            {compatibility.conflicts.map((c, idx) => (
              <p key={`compat-c-${idx}`} className="leading-relaxed">
                <strong>Конфликт: </strong>
                {c.reason}
              </p>
            ))}
            {compatibility.overloadWarning && (
              <p className="leading-relaxed">{compatibility.overloadWarning}</p>
            )}
          </div>
        )}

        {/* 3A: Primary Technology Selector */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Ведущая технология (структура этапов урока)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Выберите 1 базовую модель — Аура и методический аудит будут проверять соблюдение её этапов.
              </p>
            </div>
            <span className="text-xs font-semibold text-amber-700 tabular-nums">
              Этапов в модели: {selectedPrimaryModel.canonicalStages.length}
            </span>
          </div>

          <div
            role="radiogroup"
            aria-label="Ведущая педагогическая технология"
            className="grid grid-cols-1 md:grid-cols-2 gap-3"
          >
            {PRIMARY_TECHNOLOGY_MODELS.map((model) => {
              const isSelected = primaryTechnologyId === model.id;
              return (
                <button
                  key={model.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => onSelectPrimaryTechnology(model.id)}
                  className={`flex flex-col justify-between gap-1.5 p-4 rounded-xl border text-left transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                    isSelected
                      ? 'border-amber-400 bg-amber-50/75 shadow-[0_0_0_1px_rgba(245,158,11,0.45)]'
                      : 'border-slate-200/90 bg-white hover:border-amber-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-sm font-bold text-slate-900 leading-snug">
                      {model.name}
                    </div>
                    <span className="text-[11px] font-mono font-semibold text-amber-800 shrink-0 tabular-nums">
                      {model.canonicalStages.length} эт.
                    </span>
                  </div>
                  <div className="text-[11px] font-medium text-slate-500">
                    {model.authorOrOrigin}
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{model.description}</p>
                </button>
              );
            })}
          </div>

          {/* Canonical Blueprint Preview */}
          <div
            data-testid="primary-tech-blueprint"
            className="rounded-xl border border-amber-200/80 bg-amber-50/40 p-4 space-y-2.5"
          >
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
              <Layers className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Канонический скелет этапов: {selectedPrimaryModel.name}</span>
            </div>
            <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
              {selectedPrimaryModel.canonicalStages.map((st, idx) => (
                <li
                  key={`${selectedPrimaryModel.id}-bp-${idx}`}
                  className="rounded-lg bg-white/90 border border-amber-200/60 px-3 py-2"
                >
                  <div className="font-semibold text-slate-900 leading-snug">{st.title}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">{st.purpose}</div>
                </li>
              ))}
            </ol>
          </div>
        </div>

        <hr className="border-slate-100" />

        {/* 3B: Supporting Technologies (Multi-select) */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Дополнительные педагогические технологии
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Рекомендуется 1–2 совместимые технологии, чтобы не перегрузить урок на 45 минут.
              </p>
            </div>
            <span className="text-xs font-semibold text-amber-700 tabular-nums">
              Выбрано: {technologies.length}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {PEDAGOGICAL_TECHNOLOGIES.map((tech) => {
              const isSelected = technologies.includes(tech.id);
              return (
                <button
                  key={tech.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onToggleTechnology(tech.id)}
                  className={`flex items-start justify-between gap-3 p-4 rounded-xl border text-left transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                    isSelected
                      ? 'border-amber-400 bg-amber-50/70 shadow-[0_0_0_1px_rgba(245,158,11,0.45)]'
                      : 'border-slate-200/90 bg-white hover:border-amber-300'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900">{tech.name}</div>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">{tech.description}</p>
                  </div>
                  <span
                    aria-hidden="true"
                    className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                      isSelected
                        ? 'bg-amber-500 border-amber-500 text-white'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    {isSelected && <Check className="w-3.5 h-3.5 stroke-[2.75]" />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
