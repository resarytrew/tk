import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { buildUsageRecord } from '../../src/utils/aiUsage';
import type { AiUsageRecord, GroundingCitation } from '../../src/types/lesson';

export const PRIMARY_MODEL = 'gemini-4-hydrogen';
export const FALLBACK_MODEL = 'gemini-3.1-flash-lite';

export function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    const err = new Error(
      'API-ключ Gemini не настроен. Проверьте переменную GEMINI_API_KEY в панели Settings > Secrets.'
    );
    (err as Error & { status?: number }).status = 503;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function extractUsage(
  response: {
    usageMetadata?: {
      promptTokenCount?: number;
      candidatesTokenCount?: number;
      thoughtsTokenCount?: number;
      totalTokenCount?: number;
    };
  },
  endpoint: string,
  modelUsed: string = PRIMARY_MODEL
): AiUsageRecord {
  const meta = response.usageMetadata ?? {};
  return buildUsageRecord({
    model: modelUsed,
    endpoint,
    promptTokens: meta.promptTokenCount ?? 0,
    outputTokens: meta.candidatesTokenCount ?? 0,
    thinkingTokens: meta.thoughtsTokenCount ?? 0,
    totalTokens: meta.totalTokenCount ?? 0,
  });
}

export function mergeBilledUsageRecords(
  records: AiUsageRecord[],
  endpoint: string,
  fallbackModel: string = PRIMARY_MODEL
): AiUsageRecord {
  if (records.length === 0) {
    return buildUsageRecord({
      model: fallbackModel,
      endpoint,
      promptTokens: 0,
      outputTokens: 0,
      thinkingTokens: 0,
      totalTokens: 0,
    });
  }
  if (records.length === 1) return records[0];
  const last = records[records.length - 1];
  return {
    model: last.model,
    endpoint,
    promptTokens: records.reduce((s, r) => s + r.promptTokens, 0),
    outputTokens: records.reduce((s, r) => s + r.outputTokens, 0),
    thinkingTokens: records.reduce((s, r) => s + r.thinkingTokens, 0),
    totalTokens: records.reduce((s, r) => s + r.totalTokens, 0),
    estimatedCostUsd: Number(
      records.reduce((s, r) => s + r.estimatedCostUsd, 0).toFixed(6)
    ),
    timestamp: last.timestamp,
  };
}

export function sanitizeCitationUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string') return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function extractGroundingCitations(response: unknown): GroundingCitation[] {
  const resp = response as {
    candidates?: Array<{
      groundingMetadata?: {
        groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
      };
    }>;
  };
  const chunks = resp?.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return [];
  const seen = new Set<string>();
  const citations: GroundingCitation[] = [];
  for (const chunk of chunks) {
    const safeUrl = sanitizeCitationUrl(chunk?.web?.uri);
    if (!safeUrl || seen.has(safeUrl)) continue;
    seen.add(safeUrl);
    const title =
      typeof chunk?.web?.title === 'string' && chunk.web.title.trim()
        ? chunk.web.title.trim()
        : safeUrl;
    citations.push({ title, url: safeUrl });
  }
  return citations.slice(0, 8);
}

/**
 * Phase A of Two-Phase Grounding:
 * Uses Gemini with built-in Google Search Grounding to retrieve verified facts, verbatim excerpts,
 * and authoritative citations without forcing JSON schema in the same call.
 */
export async function runSearchGroundingPhase(params: {
  endpoint: string;
  queryPrompt: string;
  systemInstruction?: string;
}): Promise<{
  summaryText: string;
  citations: GroundingCitation[];
  usage: AiUsageRecord;
}> {
  const ai = getAiClient();
  const response = await ai.models.generateContent({
    model: PRIMARY_MODEL,
    contents: params.queryPrompt,
    config: {
      ...(params.systemInstruction ? { systemInstruction: params.systemInstruction } : {}),
      tools: [{ googleSearch: {} }],
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  const usage = extractUsage(response, `${params.endpoint}:grounding`, PRIMARY_MODEL);
  const citations = extractGroundingCitations(response);
  const summaryText = (response.text ?? '').trim();

  return { summaryText, citations, usage };
}

/**
 * Structured JSON generation with retry and fallback to gemini-3.1-flash-lite.
 * Follows Gemini 4 guidelines: no temperature/topP/topK/candidateCount/thinkingBudget.
 */
export async function generateJsonWithRetry<T>(params: {
  endpoint: string;
  systemInstruction: string;
  prompt: string;
  schema: Record<string, unknown>;
  thinkingMode?: 'standard' | 'deep';
  validate?: (raw: unknown) => T;
}): Promise<{ data: T; usage: AiUsageRecord }> {
  const ai = getAiClient();
  let lastError: unknown;
  const billedAttempts: AiUsageRecord[] = [];

  const attempts: { model: string; thinkingLevel: ThinkingLevel; delayMs: number }[] =
    params.thinkingMode === 'deep'
      ? [
          { model: PRIMARY_MODEL, thinkingLevel: ThinkingLevel.MEDIUM, delayMs: 800 },
          { model: PRIMARY_MODEL, thinkingLevel: ThinkingLevel.LOW, delayMs: 1400 },
          { model: FALLBACK_MODEL, thinkingLevel: ThinkingLevel.LOW, delayMs: 0 },
        ]
      : [
          { model: PRIMARY_MODEL, thinkingLevel: ThinkingLevel.LOW, delayMs: 800 },
          { model: PRIMARY_MODEL, thinkingLevel: ThinkingLevel.LOW, delayMs: 1400 },
          { model: FALLBACK_MODEL, thinkingLevel: ThinkingLevel.LOW, delayMs: 0 },
        ];

  for (let i = 0; i < attempts.length; i++) {
    const { model, thinkingLevel, delayMs } = attempts[i];
    try {
      const response = await ai.models.generateContent({
        model,
        contents: params.prompt,
        config: {
          systemInstruction: params.systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: params.schema,
          thinkingConfig: { thinkingLevel },
        },
      });
      billedAttempts.push(extractUsage(response, params.endpoint, model));

      const text = (response.text ?? '').trim();
      if (!text) {
        throw new Error('Модель вернула пустой ответ.');
      }
      const parsed: unknown = JSON.parse(text);
      const data = params.validate ? params.validate(parsed) : (parsed as T);
      const usage = mergeBilledUsageRecords(billedAttempts, params.endpoint, model);
      return { data, usage };
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : '';
      if (
        msg.includes('API_KEY') ||
        msg.includes('PERMISSION_DENIED') ||
        msg.includes('не настроен')
      ) {
        throw err;
      }
      if (delayMs > 0) {
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }
  throw lastError;
}
