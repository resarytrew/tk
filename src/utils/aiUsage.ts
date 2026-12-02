import type { AiUsageRecord, AiUsageSummary } from '../types/lesson';

/**
 * Reference per-1M-token pricing in USD (indicative Flash-tier rates for cost awareness).
 * Actual billing depends on the user's API tier and Google Cloud pricing.
 */
const MODEL_RATES_USD_PER_1M: Record<string, { input: number; output: number }> = {
  'gemini-4-hydrogen': { input: 0.3, output: 2.5 },
  'gemini-3.1-flash-lite': { input: 0.1, output: 0.4 },
  default: { input: 0.3, output: 2.5 },
};

export const USD_TO_RUB_ESTIMATE = 95;

export function createEmptyAiUsage(): AiUsageSummary {
  return {
    requestCount: 0,
    promptTokens: 0,
    outputTokens: 0,
    thinkingTokens: 0,
    totalTokens: 0,
    estimatedCostUsd: 0,
    lastRequest: null,
  };
}

export function estimateTokenCostUsd(
  model: string,
  promptTokens: number,
  outputTokens: number,
  thinkingTokens = 0
): number {
  const rate = MODEL_RATES_USD_PER_1M[model] ?? MODEL_RATES_USD_PER_1M.default;
  const safePrompt = Math.max(0, Number(promptTokens) || 0);
  const safeOut = Math.max(0, Number(outputTokens) || 0) + Math.max(0, Number(thinkingTokens) || 0);
  const usd = (safePrompt / 1_000_000) * rate.input + (safeOut / 1_000_000) * rate.output;
  return Math.round(usd * 1_000_000) / 1_000_000;
}

export function buildUsageRecord(params: {
  model: string;
  endpoint: string;
  promptTokens?: number;
  outputTokens?: number;
  thinkingTokens?: number;
  totalTokens?: number;
}): AiUsageRecord {
  const promptTokens = Math.max(0, Math.round(Number(params.promptTokens) || 0));
  const outputTokens = Math.max(0, Math.round(Number(params.outputTokens) || 0));
  const thinkingTokens = Math.max(0, Math.round(Number(params.thinkingTokens) || 0));
  const totalTokens = Math.max(
    promptTokens + outputTokens + thinkingTokens,
    Math.round(Number(params.totalTokens) || 0)
  );
  const estimatedCostUsd = estimateTokenCostUsd(
    params.model,
    promptTokens,
    outputTokens,
    thinkingTokens
  );

  return {
    model: params.model,
    endpoint: params.endpoint,
    promptTokens,
    outputTokens,
    thinkingTokens,
    totalTokens,
    estimatedCostUsd,
    timestamp: new Date().toISOString(),
  };
}

export function accumulateAiUsage(
  current: AiUsageSummary | undefined,
  record: AiUsageRecord | undefined | null
): AiUsageSummary {
  const base = current ?? createEmptyAiUsage();
  if (!record) return base;
  return {
    requestCount: base.requestCount + 1,
    promptTokens: base.promptTokens + (Number(record.promptTokens) || 0),
    outputTokens: base.outputTokens + (Number(record.outputTokens) || 0),
    thinkingTokens: base.thinkingTokens + (Number(record.thinkingTokens) || 0),
    totalTokens: base.totalTokens + (Number(record.totalTokens) || 0),
    estimatedCostUsd:
      Math.round((base.estimatedCostUsd + (Number(record.estimatedCostUsd) || 0)) * 1_000_000) /
      1_000_000,
    lastRequest: record,
  };
}

export function formatEstimatedRub(usd: number): string {
  const rub = Math.max(0, Number(usd) || 0) * USD_TO_RUB_ESTIMATE;
  if (rub === 0) return '0,00 ₽';
  if (rub < 0.01) return '< 0,01 ₽';
  return `${rub.toFixed(2).replace('.', ',')} ₽`;
}
