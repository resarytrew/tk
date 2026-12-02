/**
 * Client & server PII sanitization filter for protecting student privacy
 * before transmitting lesson context or classroom notes to external AI APIs.
 * Preserves historical personalities while masking phone numbers, emails,
 * SNILS/passport sequences, and sensitive student-labeled personal names/diagnoses.
 */

export interface PrivacySanitizationReport {
  redactionCount: number;
  redactedCategories: string[];
}

const PHONE_RE = /(?:\+7|8)[\s\-()]*(?:\d[\s\-()]*){10}/g;
const EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const SNILS_RE = /\b\d{3}[-\s]?\d{3}[-\s]?\d{3}[-\s]?\d{2}\b/g;

// Student-identifying markers followed by Cyrillic full names (e.g. "ученик Иванов Иван", "ученица Петрова А.С.")
const STUDENT_NAME_RE =
  /\b(ученик[ауе]?|учениц[аыуе]|школьник[ауе]?|реб[её]н(?:ок|ка|ку)|мальчик[ау]?|девочк[аиу]|обучающ(?:ийся|егося|аяся))\s+([А-ЯЁ][а-яё]{2,}(?:\s+[А-ЯЁ][а-яё]{2,}){1,2}|[А-ЯЁ][а-яё]{2,}\s+[А-ЯЁ]\.\s?[А-ЯЁ]\.?)/g;

// Explicit medical diagnosis codes (ICD-10 like F84.0, G40.1) or explicit "диагноз: ..." clauses
const ICD_DIAGNOSIS_RE = /\b[FGQ]\d{2}(?:\.\d{1,2})?\b/g;
const EXPLICIT_DIAGNOSIS_RE = /(диагноз(?:ом|а)?\s*[:—-]\s*)([^.;\n]{3,80})/gi;

export function sanitizeTextForAi(input: string): {
  text: string;
  report: PrivacySanitizationReport;
} {
  if (!input || typeof input !== 'string') {
    return { text: '', report: { redactionCount: 0, redactedCategories: [] } };
  }

  let text = input;
  let redactionCount = 0;
  const categories = new Set<string>();

  const replaceWithTag = (regex: RegExp, replacement: string, category: string) => {
    text = text.replace(regex, (match) => {
      redactionCount += 1;
      categories.add(category);
      return replacement.replace('$MATCH', match);
    });
  };

  replaceWithTag(PHONE_RE, '[телефон скрыт]', 'телефоны');
  replaceWithTag(EMAIL_RE, '[email скрыт]', 'email-адреса');
  replaceWithTag(SNILS_RE, '[идентификатор скрыт]', 'идентификаторы');

  text = text.replace(STUDENT_NAME_RE, (_m, roleWord: string) => {
    redactionCount += 1;
    categories.add('ФИО учащихся');
    return `${roleWord} [учащийся]`;
  });

  replaceWithTag(ICD_DIAGNOSIS_RE, '[особые образовательные потребности]', 'медицинские коды');
  text = text.replace(EXPLICIT_DIAGNOSIS_RE, (_m, prefix: string) => {
    redactionCount += 1;
    categories.add('медицинские сведения');
    return `${prefix}[обезличенные образовательные потребности]`;
  });

  return {
    text,
    report: {
      redactionCount,
      redactedCategories: Array.from(categories),
    },
  };
}

/**
 * Recursively sanitizes any JSON-serializable payload sent to Gemini API.
 */
export function sanitizePayloadForAi<T>(payload: T): {
  sanitized: T;
  report: PrivacySanitizationReport;
} {
  let totalRedactions = 0;
  const allCategories = new Set<string>();

  function walk(node: unknown): unknown {
    if (typeof node === 'string') {
      const { text, report } = sanitizeTextForAi(node);
      if (report.redactionCount > 0) {
        totalRedactions += report.redactionCount;
        report.redactedCategories.forEach((c) => allCategories.add(c));
      }
      return text;
    }
    if (Array.isArray(node)) {
      return node.map(walk);
    }
    if (node && typeof node === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        out[k] = walk(v);
      }
      return out;
    }
    return node;
  }

  const sanitized = walk(payload) as T;
  return {
    sanitized,
    report: {
      redactionCount: totalRedactions,
      redactedCategories: Array.from(allCategories),
    },
  };
}
