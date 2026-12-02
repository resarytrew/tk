import {
  AlertTriangle,
  BrainCircuit,
  Check,
  CheckCircle2,
  HelpCircle,
  Loader2,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { getExpertModeById, getExpertReviewTargetSpec } from '../data/auraExpertModes';
import type {
  ExpertReview,
  ExpertReviewFindingStatus,
  ExpertReviewProposal,
  ExpertReviewTarget,
  ExpertReviewVerdict,
} from '../types/lesson';

interface StageExpertReviewPanelProps {
  target: ExpertReviewTarget;
  review?: ExpertReview | null;
  isStale: boolean;
  isLoading: boolean;
  disabled?: boolean;
  disabledHint?: string;
  onRunReview: () => void;
  onAcceptProposal?: (proposal: ExpertReviewProposal) => void;
  onSetDecision: (decision: 'accepted' | 'keep_own') => void;
}

const VERDICT_STYLES: Record<
  ExpertReviewVerdict,
  { label: string; border: string; bg: string; text: string }
> = {
  approved: {
    label: 'Согласовано',
    border: 'border-emerald-200',
    bg: 'bg-emerald-50/60',
    text: 'text-emerald-800',
  },
  recommendations: {
    label: 'Есть рекомендации',
    border: 'border-amber-200',
    bg: 'bg-amber-50/60',
    text: 'text-amber-800',
  },
  contradictions: {
    label: 'Есть противоречия',
    border: 'border-rose-200',
    bg: 'bg-rose-50/60',
    text: 'text-rose-800',
  },
  insufficient_data: {
    label: 'Недостаточно данных',
    border: 'border-slate-300',
    bg: 'bg-slate-100/80',
    text: 'text-slate-700',
  },
};

const FINDING_META: Record<
  ExpertReviewFindingStatus,
  { label: string; text: string; border: string; bg: string }
> = {
  ok: {
    label: 'Корректно',
    text: 'text-emerald-700',
    border: 'border-emerald-200/80',
    bg: 'bg-emerald-50/30',
  },
  recommendation: {
    label: 'Рекомендация',
    text: 'text-amber-800',
    border: 'border-amber-200/90',
    bg: 'bg-amber-50/40',
  },
  contradiction: {
    label: 'Противоречие',
    text: 'text-rose-700',
    border: 'border-rose-200/90',
    bg: 'bg-rose-50/40',
  },
  insufficient_data: {
    label: 'Нет данных',
    text: 'text-slate-700',
    border: 'border-slate-200',
    bg: 'bg-slate-50/80',
  },
};

function FindingIcon({ status }: { status: ExpertReviewFindingStatus }) {
  if (status === 'ok') return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />;
  if (status === 'recommendation')
    return <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />;
  if (status === 'contradiction')
    return <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />;
  return <HelpCircle className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />;
}

export function StageExpertReviewPanel({
  target,
  review,
  isStale,
  isLoading,
  disabled = false,
  disabledHint,
  onRunReview,
  onAcceptProposal,
  onSetDecision,
}: StageExpertReviewPanelProps) {
  const spec = getExpertReviewTargetSpec(target);
  const mode = getExpertModeById(spec.expertMode);
  const verdictMeta = review ? VERDICT_STYLES[review.verdict] : null;

  return (
    <section
      aria-label={spec.title}
      data-testid={`stage-review-panel-${target}`}
      className="rounded-2xl border border-slate-200/90 bg-slate-50/60 p-4 sm:p-5 space-y-3.5"
    >
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-lg bg-white border border-slate-200 text-amber-700 flex items-center justify-center shrink-0 mt-0.5">
            <BrainCircuit className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-[11px] font-mono font-bold text-amber-700">
                {mode.code} · {mode.title}
              </span>
              {verdictMeta && (
                <span
                  data-testid={`stage-review-verdict-${target}`}
                  className={`text-[11px] font-bold px-2 py-0.5 rounded border ${verdictMeta.border} ${verdictMeta.bg} ${verdictMeta.text}`}
                >
                  {verdictMeta.label}
                </span>
              )}
              {review && isStale && (
                <span
                  data-testid={`stage-review-stale-${target}`}
                  className="text-[11px] font-semibold px-2 py-0.5 rounded border border-amber-300 bg-amber-50 text-amber-900"
                >
                  Устарело после правок
                </span>
              )}
              {review && review.teacherDecision === 'accepted' && !isStale && (
                <span
                  data-testid={`stage-review-decision-${target}`}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Согласовано педагогом
                </span>
              )}
              {review && review.teacherDecision === 'keep_own' && !isStale && (
                <span
                  data-testid={`stage-review-decision-${target}`}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700"
                >
                  <Check className="w-3.5 h-3.5 text-slate-500" />
                  Сохранена авторская формулировка
                </span>
              )}
            </div>
            <h4 className="text-sm font-bold text-slate-900 mt-0.5">{spec.title}</h4>
            <p className="text-xs text-slate-500 leading-relaxed">{spec.subtitle}</p>
          </div>
        </div>

        <button
          type="button"
          disabled={isLoading || disabled}
          onClick={onRunReview}
          data-testid={`stage-review-btn-${target}`}
          title={disabled && disabledHint ? disabledHint : undefined}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:border-amber-400 hover:bg-amber-50/70 text-xs font-bold text-slate-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          {isLoading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5 text-amber-600" />
          )}
          {isLoading
            ? 'Экспертиза...'
            : review
            ? 'Обновить экспертизу'
            : 'Провести экспертизу блока'}
        </button>
      </div>

      {disabled && disabledHint && !review && (
        <p className="text-xs text-slate-500 italic">{disabledHint}</p>
      )}

      {/* Review Body */}
      {review && (
        <div className="space-y-3 pt-1">
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm text-slate-800 leading-relaxed bg-white ${
              verdictMeta ? verdictMeta.border : 'border-slate-200'
            }`}
          >
            {review.summary}
          </div>

          {review.findings.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {review.findings.map((finding) => {
                const fMeta = FINDING_META[finding.status];
                return (
                  <div
                    key={finding.id}
                    className={`rounded-xl border p-3 space-y-1 bg-white ${fMeta.border}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-1.5 text-xs font-bold text-slate-900 leading-snug">
                        <FindingIcon status={finding.status} />
                        <span>{finding.criterion}</span>
                      </div>
                      <span className={`text-[10px] font-bold shrink-0 ${fMeta.text}`}>
                        {fMeta.label}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed">{finding.comment}</p>
                    {finding.suggestion && (
                      <p className="text-[11px] text-slate-600 leading-snug">
                        <strong className="text-slate-800">Рекомендация: </strong>
                        {finding.suggestion}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Optional Concrete Single-Field Proposal */}
          {review.recommendedProposal && (
            <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-3.5 space-y-2">
              <div className="text-xs font-bold text-amber-950">
                Предложенная редакция: {review.recommendedProposal.label}
              </div>
              <p className="text-xs sm:text-sm text-slate-800 bg-white rounded-lg border border-amber-200/80 px-3 py-2 leading-relaxed">
                {review.recommendedProposal.value}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                {onAcceptProposal && (
                  <button
                    type="button"
                    data-testid={`stage-review-accept-${target}`}
                    onClick={() => onAcceptProposal(review.recommendedProposal!)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5 text-amber-400" />
                    Принять рекомендацию
                  </button>
                )}
                <button
                  type="button"
                  data-testid={`stage-review-keep-own-${target}`}
                  onClick={() => onSetDecision('keep_own')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
                >
                  Сохранить авторскую формулировку
                </button>
              </div>
            </div>
          )}

          {/* Decision Bar when there is no single-field proposal */}
          {!review.recommendedProposal && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/70">
              <span className="text-[11px] text-slate-500">
                Зафиксируйте решение педагога — Аура учтёт его на следующих этапах:
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid={`stage-review-accept-${target}`}
                  onClick={() => onSetDecision('accepted')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    review.teacherDecision === 'accepted'
                      ? 'bg-emerald-700 text-white'
                      : 'bg-slate-900 hover:bg-slate-800 text-white'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                  {review.verdict === 'approved'
                    ? 'Подтвердить согласование'
                    : 'Принять и учесть замечания'}
                </button>
                <button
                  type="button"
                  data-testid={`stage-review-keep-own-${target}`}
                  onClick={() => onSetDecision('keep_own')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                    review.teacherDecision === 'keep_own'
                      ? 'border-slate-900 bg-slate-100 text-slate-900'
                      : 'border-slate-300 bg-white hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  Сохранить авторский вариант
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
