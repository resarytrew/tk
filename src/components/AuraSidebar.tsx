import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Coins,
  GitCommit,
  Loader2,
  Lock,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  Send,
  Sparkles,
} from 'lucide-react';
import type {
  AuraExpertModeId,
  ChatMessage,
  CoDesignPhase,
  LessonDraft,
  LessonPatchProposal,
  StepId,
} from '../types/lesson';
import { AURA_EXPERT_MODES, getExpertModeById } from '../data/auraExpertModes';
import { COMMUNICATION_TONES, KEY_FOCUSES, PEDAGOGICAL_STYLES } from '../data/catalogs';
import { isFieldLocked } from '../domain/lessonPatchEngine';
import { createEmptyAiUsage, formatEstimatedRub } from '../utils/aiUsage';

interface AuraSidebarProps {
  draft: LessonDraft;
  currentStep: StepId;
  activeExpertMode: AuraExpertModeId;
  onSelectExpertMode: (mode: AuraExpertModeId) => void;
  currentCoDesignPhase?: CoDesignPhase;
  onSelectCoDesignPhase?: (phase: CoDesignPhase) => void;
  messages: ChatMessage[];
  isLoading: boolean;
  error: string | null;
  isOpen: boolean;
  onToggleOpen: () => void;
  onSendMessage: (text: string) => void;
  onApplyPatchProposal?: (
    proposal: LessonPatchProposal,
    selectedFieldPaths: string[]
  ) => void;
  onRollbackLastSnapshot?: () => void;
  onResetUsage: () => void;
}

const COMPACT_TAB_LABELS: Record<AuraExpertModeId, string> = {
  goal_setting: 'Цели',
  subject_expert: 'Предмет',
  tech_expert: 'Технол.',
  didactics_expert: 'Дидакт.',
  organization_expert: 'Урок',
};

const CO_DESIGN_PHASES: { id: CoDesignPhase; short: string; label: string }[] = [
  { id: 'diagnose', short: '1. Диагн.', label: 'Диагностика замысла' },
  { id: 'contradictions', short: '2. Риски', label: 'Выявление противоречий' },
  { id: 'alternatives', short: '3. Альтерн.', label: 'Предложение альтернатив' },
  { id: 'rationale', short: '4. Обосн.', label: 'Методическое обоснование' },
  { id: 'align', short: '5. Согл.', label: 'Согласование решения' },
  { id: 'apply', short: '6. Патч', label: 'Точечное применение' },
  { id: 'reflect', short: '7. Рефл.', label: 'Рефлексия итога' },
];

function renderFormattedInline(text: string) {
  const tokens = text.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*)/g);
  return tokens.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={idx} className="italic">
          {part.slice(1, -1)}
        </em>
      );
    }
    return part;
  });
}

function formatPreviewValue(val: unknown): string {
  if (val === null || val === undefined || val === '') return '— (пусто)';
  if (typeof val === 'string') return val.length > 160 ? `${val.slice(0, 157)}...` : val;
  if (Array.isArray(val)) return `[${val.length} эл.] ${val.slice(0, 2).join('; ')}`;
  return JSON.stringify(val).slice(0, 140);
}

function PatchProposalCard({
  draft,
  proposal,
  onApply,
}: {
  draft: LessonDraft;
  proposal: LessonPatchProposal;
  onApply: (proposal: LessonPatchProposal, selectedFieldPaths: string[]) => void;
}) {
  const [selectedPaths, setSelectedPaths] = useState<string[]>(() =>
    proposal.changes
      .filter((c) => !isFieldLocked(draft, c.fieldPath))
      .map((c) => c.fieldPath)
  );
  const isStale = proposal.baseRevisionId !== (draft.revisionId ?? 1);

  const togglePath = (path: string) => {
    setSelectedPaths((prev) =>
      prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path]
    );
  };

  return (
    <div className="mt-2.5 rounded-xl border border-amber-300 bg-amber-50/60 p-3 space-y-2.5 text-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="font-bold text-amber-950 flex items-center gap-1.5">
          <GitCommit className="w-3.5 h-3.5 text-amber-700 shrink-0" />
          <span>Патч карты: {proposal.summary}</span>
        </div>
        <span className="font-mono text-[10px] text-slate-500 shrink-0">
          rev #{proposal.baseRevisionId}
        </span>
      </div>

      {proposal.rationale && (
        <p className="text-[11px] text-slate-700 leading-snug">{proposal.rationale}</p>
      )}

      <div className="space-y-2">
        {proposal.changes.map((chg) => {
          const locked = isFieldLocked(draft, chg.fieldPath);
          const checked = selectedPaths.includes(chg.fieldPath) && !locked;
          return (
            <label
              key={chg.fieldPath}
              className={`block rounded-lg border p-2 space-y-1 ${
                locked
                  ? 'border-slate-200 bg-slate-100/70 opacity-75'
                  : 'border-amber-200/80 bg-white cursor-pointer'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  disabled={locked || isStale}
                  checked={checked}
                  onChange={() => togglePath(chg.fieldPath)}
                  className="accent-amber-500"
                />
                <span className="font-semibold text-slate-900">{chg.label}</span>
                {locked && (
                  <span className="ml-auto inline-flex items-center gap-0.5 text-[10px] font-bold text-amber-800">
                    <Lock className="w-2.5 h-2.5" />
                    Замок
                  </span>
                )}
              </div>
              <div className="text-[11px] text-slate-500 line-through">
                Было: {formatPreviewValue(chg.before)}
              </div>
              <div className="text-[11px] text-emerald-800 font-medium">
                Стало: {formatPreviewValue(chg.after)}
              </div>
            </label>
          );
        })}
      </div>

      {isStale ? (
        <p className="text-[11px] text-rose-700 font-medium">
          Карта уже изменена (текущая rev #{draft.revisionId ?? 1}). Попросите Ауру пересчитать патч, чтобы не затереть ваши правки.
        </p>
      ) : (
        <button
          type="button"
          disabled={selectedPaths.length === 0}
          onClick={() => onApply(proposal, selectedPaths)}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold disabled:opacity-40 cursor-pointer"
        >
          <Check className="w-3.5 h-3.5" />
          Применить выбранное ({selectedPaths.length})
        </button>
      )}
    </div>
  );
}

export function AuraSidebar({
  draft,
  currentStep,
  activeExpertMode,
  onSelectExpertMode,
  currentCoDesignPhase,
  onSelectCoDesignPhase,
  messages,
  isLoading,
  error,
  isOpen,
  onToggleOpen,
  onSendMessage,
  onApplyPatchProposal,
  onRollbackLastSnapshot,
  onResetUsage,
}: AuraSidebarProps) {
  const [input, setInput] = useState('');
  const [avatarFailed, setAvatarFailed] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement>(null);

  const usage = draft.aiUsage ?? createEmptyAiUsage();
  const activeModeSpec = getExpertModeById(activeExpertMode);
  const activePhase: CoDesignPhase =
    currentCoDesignPhase ?? draft.coDesignSession?.currentPhase ?? 'diagnose';
  const agreedDecisionsCount = (draft.coDesignSession?.decisions ?? []).filter(
    (d) => d.status === 'agreed'
  ).length;
  const hasSnapshots = (draft.versionHistory?.length ?? 0) > 0;

  const styleLabel =
    PEDAGOGICAL_STYLES.find((s) => s.id === draft.agent.style)?.shortLabel ?? 'Конструктивизм';
  const toneLabel =
    COMMUNICATION_TONES.find((t) => t.id === draft.agent.tone)?.shortLabel ?? 'Поддерживающий';
  const focusLabel =
    KEY_FOCUSES.find((f) => f.id === draft.agent.focus)?.shortLabel ?? 'Вовлечённость';

  useEffect(() => {
    if (messages.length > 1 || isLoading) {
      const container = chatScrollRef.current;
      if (container) {
        container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
      }
    }
  }, [messages.length, isLoading]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isLoading) return;
    onSendMessage(trimmed);
    setInput('');
  };

  return (
    <div className="no-print relative flex shrink-0">
      {/* Seam toggle button matching the reference layout */}
      <button
        type="button"
        onClick={onToggleOpen}
        aria-label={isOpen ? 'Свернуть панель AI-ассистента Аура' : 'Открыть панель AI-ассистента Аура'}
        title={isOpen ? 'Свернуть панель Ауры' : 'Открыть панель Ауры'}
        className="hidden lg:flex items-center justify-center w-8 h-8 rounded-full bg-slate-800 text-white shadow-md hover:bg-slate-700 transition-colors fixed right-3 top-1/2 -translate-y-1/2 z-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
        style={{ right: isOpen ? '344px' : '12px' }}
      >
        {isOpen ? <PanelRightClose className="w-4 h-4" /> : <PanelRightOpen className="w-4 h-4" />}
      </button>

      {isOpen && (
        <aside
          aria-label="AI-ассистент Аура"
          className="w-full lg:w-[360px] bg-white border-t lg:border-t-0 lg:border-l border-slate-200/90 flex flex-col lg:h-screen lg:sticky lg:top-0"
        >
          {/* Header with Avatar, Live Agent Persona Summary & 5 Expert Modes */}
          <div className="px-4 py-3 border-b border-slate-200/80 bg-white space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                {!avatarFailed ? (
                  <img
                    src="/src/assets/images/avatar_aura_designer_1795927082309.jpg"
                    alt="Аура — педагогический дизайнер"
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarFailed(true)}
                    className="w-10 h-10 rounded-full object-cover border border-amber-200 shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-amber-100 text-amber-800 flex items-center justify-center font-bold text-base shrink-0">
                    А
                  </div>
                )}
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-slate-900 leading-tight">Аура</h2>
                  <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                    Сопроектировщик · решений: {agreedDecisionsCount}
                  </p>
                </div>
              </div>
              {hasSnapshots && onRollbackLastSnapshot && (
                <button
                  type="button"
                  onClick={onRollbackLastSnapshot}
                  title="Откатить последний патч / снимок версии"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 hover:border-amber-300 hover:bg-amber-50 text-[10px] font-semibold text-slate-700 cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  Откат
                </button>
              )}
            </div>

            {/* Clean unboxed persona metadata */}
            <div
              data-testid="aura-persona-summary"
              className="pt-1.5 border-t border-slate-100 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600"
            >
              <span className="font-medium text-slate-800">{styleLabel}</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className="font-medium text-amber-700">{toneLabel}</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>{focusLabel}</span>
            </div>

            {/* 7-Phase CoDesignProtocol Strip (Clarification #2) */}
            <div className="space-y-1">
              <div className="flex items-center gap-1 overflow-x-auto thin-scrollbar pb-0.5">
                {CO_DESIGN_PHASES.map((ph) => {
                  const isActive = ph.id === activePhase;
                  return (
                    <button
                      key={ph.id}
                      type="button"
                      title={ph.label}
                      onClick={() => onSelectCoDesignPhase?.(ph.id)}
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-slate-100 text-slate-500 hover:bg-slate-200/70'
                      }`}
                    >
                      {ph.short}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 5 Professional Expert Modes Switcher */}
            <div className="space-y-1.5">
              <div
                role="tablist"
                aria-label="Экспертные режимы Ауры"
                data-testid="aura-expert-mode-bar"
                className="grid grid-cols-5 gap-1 bg-slate-100/90 p-1 rounded-xl"
              >
                {AURA_EXPERT_MODES.map((mode) => {
                  const isActive = mode.id === activeExpertMode;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      aria-label={`${mode.code} · ${mode.title}`}
                      title={`${mode.code} · ${mode.title}`}
                      data-testid={`expert-mode-btn-${mode.id}`}
                      onClick={() => onSelectExpertMode(mode.id)}
                      className={`flex flex-col items-center justify-center py-1.5 px-1 rounded-lg transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                        isActive
                          ? 'bg-slate-900 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                      }`}
                    >
                      <span
                        className={`text-[10px] font-mono font-bold leading-none ${
                          isActive ? 'text-amber-300' : 'text-slate-400'
                        }`}
                      >
                        {mode.code}
                      </span>
                      <span className="text-[10px] font-semibold mt-1 leading-none truncate max-w-full">
                        {COMPACT_TAB_LABELS[mode.id]}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div
                data-testid="aura-active-expert-info"
                className="rounded-xl bg-amber-50/55 border border-amber-200/75 px-3 py-1.5"
              >
                <div className="text-[11px] font-bold text-slate-900 leading-snug">
                  <span className="font-mono text-amber-800">{activeModeSpec.code}</span>
                  {' · '}
                  {activeModeSpec.title}
                </div>
                <p className="text-[11px] text-slate-600 leading-snug mt-0.5">
                  {activeModeSpec.focusSummary}
                </p>
              </div>
            </div>
          </div>

          {/* Conversation Stream */}
          <div
            ref={chatScrollRef}
            className="flex-1 overflow-y-auto thin-scrollbar px-4 py-3.5 space-y-3 bg-[#FAFBFC] min-h-[240px]"
          >
            {messages.map((msg) => {
              const msgMode =
                msg.role === 'assistant' && msg.expertMode
                  ? getExpertModeById(msg.expertMode)
                  : null;
              return (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[92%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'bg-slate-900 text-white rounded-br-md'
                        : 'bg-white text-slate-700 border border-slate-200/80 shadow-[0_1px_4px_rgba(15,23,42,0.03)] rounded-bl-md'
                    }`}
                  >
                    {msgMode && (
                      <div className="text-[10px] font-bold text-amber-700 mb-1 tracking-wide">
                        {msgMode.code} · {msgMode.title}
                      </div>
                    )}
                    {msg.role === 'assistant' ? renderFormattedInline(msg.content) : msg.content}

                    {/* Interactive Alternatives Chips */}
                    {msg.role === 'assistant' &&
                      msg.alternatives &&
                      msg.alternatives.length > 0 && (
                        <div className="mt-2.5 pt-2 border-t border-slate-100 space-y-1.5">
                          <div className="text-[10px] font-bold text-slate-500">
                            Выберите вариант для продолжения диалога:
                          </div>
                          {msg.alternatives.map((alt, i) => (
                            <button
                              key={`${msg.id}-alt-${i}`}
                              type="button"
                              disabled={isLoading}
                              onClick={() =>
                                onSendMessage(
                                  `Выбираю вариант «${alt.title}»: ${alt.questionOrFocus}`
                                )
                              }
                              className="w-full text-left rounded-lg border border-slate-200 hover:border-amber-400 hover:bg-amber-50/60 px-2.5 py-1.5 text-xs transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <div className="font-bold text-slate-900">{alt.title}</div>
                              <div className="text-[11px] text-slate-600">{alt.questionOrFocus}</div>
                            </button>
                          ))}
                        </div>
                      )}

                    {/* Domain-protected Diff Patch Proposal Card */}
                    {msg.role === 'assistant' &&
                      msg.patchProposal &&
                      onApplyPatchProposal && (
                        <PatchProposalCard
                          draft={draft}
                          proposal={msg.patchProposal}
                          onApply={onApplyPatchProposal}
                        />
                      )}
                  </div>
                </div>
              );
            })}

            {isLoading && (
              <div className="flex justify-start">
                <div className="bg-white border border-slate-200/80 rounded-2xl rounded-bl-md px-4 py-3 text-sm text-slate-500 flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-amber-600" />
                  <span>Аура ({activeModeSpec.shortLabel.toLowerCase()}) анализирует...</span>
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-800"
              >
                {error}
              </div>
            )}
          </div>

          {/* Expert-Mode Contextual Quick Prompts */}
          <div className="px-4 pt-2 pb-2 bg-white border-t border-slate-100">
            <p className="text-[11px] font-medium text-slate-500 mb-1 flex items-center justify-between gap-1">
              <span className="inline-flex items-center gap-1 truncate">
                <Sparkles className="w-3 h-3 text-amber-500 shrink-0" />
                Режим {activeModeSpec.code} · шаг {currentStep}
              </span>
            </p>
            <div className="flex flex-col gap-1">
              {activeModeSpec.quickPrompts.slice(0, 2).map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={isLoading}
                  onClick={() => onSendMessage(prompt)}
                  className="text-left text-[11px] leading-snug text-slate-600 hover:text-slate-900 hover:bg-amber-50/70 border border-slate-200/80 hover:border-amber-300 rounded-lg px-2.5 py-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>

          {/* Compact AI Token & Cost Counter */}
          <div
            data-testid="aura-usage-counter"
            className="px-4 py-2 bg-slate-50/80 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] text-slate-600 tabular-nums"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <Coins className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span className="truncate">
                <strong className="text-slate-800">{usage.requestCount}</strong> запр. ·{' '}
                {usage.totalTokens.toLocaleString('ru-RU')} ток. ·{' '}
                <strong className="text-amber-800">{formatEstimatedRub(usage.estimatedCostUsd)}</strong>
              </span>
            </div>
            {usage.requestCount > 0 && (
              <button
                type="button"
                onClick={onResetUsage}
                title="Сбросить счётчик токенов по уроку"
                aria-label="Сбросить счётчик токенов по уроку"
                className="p-1 rounded hover:bg-slate-200/70 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Chat Input Composer */}
          <form onSubmit={handleSubmit} className="p-3.5 bg-white border-t border-slate-200/80">
            <div className="flex items-center gap-2">
              <label htmlFor="aura-chat-input" className="sr-only">
                Спросите AI-ассистента Ауру
              </label>
              <input
                id="aura-chat-input"
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Обсудить замысел или запросить правку..."
                disabled={isLoading}
                className="flex-1 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/20 transition-colors"
              />
              <button
                type="submit"
                disabled={isLoading || !input.trim()}
                aria-label="Отправить сообщение Ауре"
                className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 transition-colors shrink-0 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </form>
        </aside>
      )}
    </div>
  );
}
