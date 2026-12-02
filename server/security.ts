import crypto from 'crypto';
import type express from 'express';
import { sanitizePayloadForAi } from '../src/domain/privacyFilter';

// Ephemeral in-memory HMAC signing secret (falls back cleanly when env secret is unset)
const SIGNING_SECRET =
  process.env.TEHKARTA_SESSION_SECRET && process.env.TEHKARTA_SESSION_SECRET.length >= 16
    ? process.env.TEHKARTA_SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const MAX_REQ_PER_MINUTE = 30;
const MAX_REQ_PER_HOUR = 180;
export const MAX_SESSION_COST_USD = 2.0;

interface SessionLedger {
  createdAt: number;
  minuteHits: number[];
  hourHits: number[];
  spentCostUsd: number;
}

const sessionStore = new Map<string, SessionLedger>();

function signSessionId(sid: string, exp: number): string {
  return crypto
    .createHmac('sha256', SIGNING_SECRET)
    .update(`${sid}.${exp}`)
    .digest('base64url');
}

export function issueSessionToken(): {
  token: string;
  expiresAt: string;
  budgetLimitUsd: number;
} {
  const sid = crypto.randomBytes(16).toString('hex');
  const exp = Date.now() + SESSION_TTL_MS;
  const sig = signSessionId(sid, exp);
  sessionStore.set(sid, {
    createdAt: Date.now(),
    minuteHits: [],
    hourHits: [],
    spentCostUsd: 0,
  });

  // Periodic cleanup of expired sessions
  if (sessionStore.size > 1500) {
    const now = Date.now();
    for (const [key, val] of sessionStore.entries()) {
      if (now - val.createdAt > SESSION_TTL_MS) {
        sessionStore.delete(key);
      }
    }
  }

  return {
    token: `${sid}.${exp}.${sig}`,
    expiresAt: new Date(exp).toISOString(),
    budgetLimitUsd: MAX_SESSION_COST_USD,
  };
}

function verifySessionToken(token: string | undefined): { valid: boolean; sid?: string } {
  if (!token || typeof token !== 'string') return { valid: false };
  const parts = token.split('.');
  if (parts.length !== 3) return { valid: false };
  const [sid, expStr, sig] = parts;
  const exp = Number(expStr);
  if (!sid || !Number.isFinite(exp) || Date.now() > exp) {
    return { valid: false };
  }
  const expected = signSessionId(sid, exp);
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return { valid: false };
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return { valid: false };
  return { valid: true, sid };
}

export function recordSessionAiCost(req: express.Request, costUsd: number): void {
  const sid = (req as express.Request & { _aiSessionId?: string })._aiSessionId;
  if (!sid || !Number.isFinite(costUsd) || costUsd <= 0) return;
  const ledger = sessionStore.get(sid);
  if (ledger) {
    ledger.spentCostUsd = Number((ledger.spentCostUsd + costUsd).toFixed(6));
  }
}

export function getSessionBudgetStatus(req: express.Request): {
  spentCostUsd: number;
  budgetLimitUsd: number;
  remainingUsd: number;
} {
  const sid = (req as express.Request & { _aiSessionId?: string })._aiSessionId;
  const spent = sid ? sessionStore.get(sid)?.spentCostUsd ?? 0 : 0;
  return {
    spentCostUsd: spent,
    budgetLimitUsd: MAX_SESSION_COST_USD,
    remainingUsd: Math.max(0, Number((MAX_SESSION_COST_USD - spent).toFixed(4))),
  };
}

/**
 * Middleware protecting all /api/ai/* routes:
 * 1. Validates ephemeral signed X-Session-Token (issued via GET /api/session, held in client JS memory).
 * 2. Enforces per-session sliding-window rate limits (minute & hour).
 * 3. Enforces per-session AI cost budget cap.
 * 4. Runs server-side PII sanitization on incoming payloads before they reach Gemini.
 */
export function aiSecurityMiddleware(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  const headerToken =
    (typeof req.headers['x-session-token'] === 'string'
      ? req.headers['x-session-token']
      : '') ||
    (typeof req.headers.authorization === 'string' &&
    req.headers.authorization.startsWith('Bearer ')
      ? req.headers.authorization.slice(7).trim()
      : '');

  const verified = verifySessionToken(headerToken);
  if (!verified.valid || !verified.sid) {
    return res.status(401).json({
      error: 'Сессия защищённого доступа к ИИ истекла или не инициализирована. Обновите сессию.',
      code: 'SESSION_REQUIRED',
    });
  }

  const now = Date.now();
  let ledger = sessionStore.get(verified.sid);
  if (!ledger) {
    ledger = {
      createdAt: now,
      minuteHits: [],
      hourHits: [],
      spentCostUsd: 0,
    };
    sessionStore.set(verified.sid, ledger);
  }

  ledger.minuteHits = ledger.minuteHits.filter((t) => t > now - 60_000);
  ledger.hourHits = ledger.hourHits.filter((t) => t > now - 3_600_000);

  if (ledger.minuteHits.length >= MAX_REQ_PER_MINUTE) {
    res.setHeader('Retry-After', '60');
    return res.status(429).json({
      error: 'Слишком много запросов к ИИ за минуту. Подождите несколько секунд и повторите.',
    });
  }
  if (ledger.hourHits.length >= MAX_REQ_PER_HOUR) {
    res.setHeader('Retry-After', '300');
    return res.status(429).json({
      error: 'Достигнут часовой лимит запросов к ИИ для текущей сессии. Попробуйте чуть позже.',
    });
  }
  if (ledger.spentCostUsd >= MAX_SESSION_COST_USD) {
    return res.status(429).json({
      error: `Достигнут защитный лимит бюджета ИИ для текущей сессии ($${MAX_SESSION_COST_USD.toFixed(2)}). Обновите страницу для начала новой сессии.`,
    });
  }

  ledger.minuteHits.push(now);
  ledger.hourHits.push(now);
  (req as express.Request & { _aiSessionId?: string })._aiSessionId = verified.sid;

  // Server-side defense-in-depth PII sanitization
  if (req.body && typeof req.body === 'object') {
    const { sanitized, report } = sanitizePayloadForAi(req.body);
    req.body = sanitized;
    if (report.redactionCount > 0) {
      res.setHeader('X-PII-Redacted', String(report.redactionCount));
    }
  }

  return next();
}
