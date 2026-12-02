import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { Type } from '@google/genai';
import {
  aiSecurityMiddleware,
  issueSessionToken,
  recordSessionAiCost,
} from './server/security';
import {
  generateJsonWithRetry,
  mergeBilledUsageRecords,
  PRIMARY_MODEL,
  runSearchGroundingPhase,
  sanitizeCitationUrl,
} from './server/ai/modelRouter';
import {
  buildCoDesignProtocolInstruction,
  CO_DESIGN_CHAT_RESPONSE_SCHEMA,
  validateCoDesignChatResponse,
} from './server/ai/coDesignProtocol';
import {
  validateAdvancedMaterialResponse,
  validateAiAuditResponse,
  validateBackwardDesignResponse,
  validateContentPlanResponse,
  validateContentScopeResponse,
  validateEvidenceRecordsResponse,
  validateFgosExtrasResponse,
  validateGoalsResponse,
  validateMaterialsResponse,
  validateRehearsalResponse,
  validateStageReviewResponse,
  validateSubjectContentResponse,
  validateTechnologyRecommendationResponse,
} from './src/utils/aiValidation';
import {
  AUDIT_14_DIRECTIONS,
  EXPERT_REVIEW_TARGETS,
  getDefaultExpertModeForStep,
  getExpertModeById,
  getExpertReviewTargetSpec,
  getTechnologyMechanismGuide,
} from './src/data/auraExpertModes';
import {
  lookupLocalNormativeAlignment,
  NORMATIVE_DB_VERSION,
} from './src/data/normativeDb';
import { composeActiveSkillsPrompt } from './src/data/pedagogicalSkills';
import { PRIMARY_TECHNOLOGY_MODELS } from './src/data/pedagogicalModels';
import { PEDAGOGICAL_TECHNOLOGIES } from './src/data/catalogs';
import { MAX_AURA_CONTEXT_DIGEST_CHARS } from './src/utils/auraContext';
import type {
  AiUsageRecord,
  CoDesignPhase,
  CollaborationModeId,
  ExpertReviewTarget,
  FgosLevel,
  GroundingCitation,
  MentorshipChallengeLevel,
  NormativeAlignment,
  PrimaryTechnologyId,
  StepId,
} from './src/types/lesson';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function clampString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  const clean = val.trim();
  return clean.length > maxLen ? clean.slice(0, maxLen) : clean;
}

function resolvePrimaryTechId(raw: unknown): PrimaryTechnologyId {
  const str = typeof raw === 'string' ? raw.trim() : '';
  if (PRIMARY_TECHNOLOGY_MODELS.some((m) => m.id === str)) {
    return str as PrimaryTechnologyId;
  }
  const byName = PRIMARY_TECHNOLOGY_MODELS.find(
    (m) => m.name.toLowerCase() === str.toLowerCase()
  );
  return byName?.id ?? 'problem_based_learning_makhmutov';
}

function buildPersonaSystemInstruction(payload: {
  subject?: string;
  agent?: {
    style?: string;
    tone?: string;
    focus?: string;
    credo?: string;
    collaborationMode?: CollaborationModeId;
    challengeLevel?: MentorshipChallengeLevel;
  };
  primaryTechnologyId?: string;
  primaryTechnologyName?: string;
  technologies?: string[];
  supportingTechnologyIds?: string[];
  parameters?: {
    grade?: string;
    durationMinutes?: number;
    topic?: string;
    umk?: string;
    level?: string;
    inclusiveClass?: boolean;
    inclusiveNotes?: string;
    fgosLevel?: string;
    includeFipi?: boolean;
    includeVpr?: boolean;
    superObjective?: string;
    textbookParagraph?: string;
    workProgramRequirements?: string;
    valueOrientations?: string;
  };
  concept?: {
    lessonMetaphor?: string;
    mainConflict?: string;
    problemQuestion?: string;
    bigIdea?: string;
  };
  contentScope?: {
    includedConcepts?: string[];
    includedFactsOrDates?: string[];
    includedPersonalities?: string[];
    excludedOutOfScope?: string[];
    scopeNotes?: string;
  };
  approvedDecisions?: string;
  includeDesignSkillIds?: string[];
  coDesignPhase?: CoDesignPhase;
}): string {
  const styleMap: Record<string, string> = {
    constructivist: 'Конструктивистский (ученик — активный исследователь и строитель знаний)',
    classical: 'Классический (системная, академически выверенная подача материала)',
    gamified: 'Игровой (обучение через сценарии, квесты, роли и игровые механики)',
    humanistic: 'Гуманистический (личность ученика, выбор, рефлексия и эмпатия в центре)',
  };
  const toneMap: Record<string, string> = {
    supportive: 'Поддерживающий, доброжелательный и мотивирующий',
    academic: 'Академический, строгий и терминологически точный',
    creative: 'Творческий, образный, с элементами сторителлинга и метафор',
    direct: 'Прямолинейный, чёткий, лаконичный и нацеленный на измеримый результат',
  };
  const focusMap: Record<string, string> = {
    engagement: 'Максимальная вовлечённость каждого ученика и интерактивность',
    uud: 'Развитие универсальных учебных действий (УУД) и метапредметных навыков',
    depth: 'Глубина предметного содержания, научные связи и концепции',
    practical: 'Практическая применимость знаний и связь с реальной жизнью',
  };

  const agent = payload.agent ?? {};
  const params = payload.parameters ?? {};
  const concept = payload.concept ?? {};
  const scope = payload.contentScope;

  const paragraph = clampString(params.textbookParagraph, 20000);
  const frp = clampString(params.workProgramRequirements, 10000);
  const values = clampString(params.valueOrientations, 3000);
  const approvedDecisions = clampString(payload.approvedDecisions, 4000);

  const primaryTechId = resolvePrimaryTechId(
    payload.primaryTechnologyId ?? payload.primaryTechnologyName
  );
  const skillsBlock = composeActiveSkillsPrompt({
    subject: payload.subject ?? '',
    primaryTechnologyId: primaryTechId,
    supportingTechnologyIds: payload.supportingTechnologyIds ?? [],
    includeDesignSkillIds: payload.includeDesignSkillIds,
    collaborationMode: agent.collaborationMode ?? 'co_design',
    challengeLevel: agent.challengeLevel ?? 'mentor',
    coDesignPhase: payload.coDesignPhase ?? 'diagnose',
  });

  const scopeLines =
    scope &&
    ((scope.includedConcepts?.length ?? 0) > 0 ||
      (scope.excludedOutOfScope?.length ?? 0) > 0)
      ? [
          'ЗАФИКСИРОВАННЫЕ ГРАНИЦЫ СОДЕРЖАНИЯ УРОКА (Шаг 2):',
          scope.includedConcepts?.length
            ? `  Включаем в урок (понятия): ${scope.includedConcepts.join(', ')}`
            : '',
          scope.includedFactsOrDates?.length
            ? `  Включаем факты/даты/законы: ${scope.includedFactsOrDates.join('; ')}`
            : '',
          scope.excludedOutOfScope?.length
            ? `  ОСОЗНАННО ВЫНОСИМ ЗА РАМКИ 45 МИН (НЕ перегружай ими урок): ${scope.excludedOutOfScope.join('; ')}`
            : '',
          scope.scopeNotes ? `  Заметка по объёму: ${clampString(scope.scopeNotes, 500)}` : '',
        ]
          .filter(Boolean)
          .join('\n')
      : '';

  return [
    'Ты — Аура, опытный российский педагогический дизайнер, методист высшей категории и когнитивный соавтор учителя на платформе «Техкарта AI».',
    'Отвечай строго на русском языке, в соответствии с актуальными требованиями ФГОС и ФОП РФ.',
    `Педагогический стиль: ${styleMap[agent.style ?? 'constructivist'] ?? agent.style}.`,
    `Тон коммуникации: ${toneMap[agent.tone ?? 'supportive'] ?? agent.tone}.`,
    `Ключевой фокус проектирования: ${focusMap[agent.focus ?? 'engagement'] ?? agent.focus}.`,
    agent.credo ? `Педагогическое кредо учителя: «${clampString(agent.credo, 400)}».` : '',
    payload.subject ? `Учебный предмет: ${clampString(payload.subject, 120)}.` : '',
    payload.primaryTechnologyName
      ? `Ведущая педагогическая технология (структура урока): ${clampString(payload.primaryTechnologyName, 160)}.`
      : '',
    payload.technologies?.length
      ? `Дополнительные педагогические технологии: ${payload.technologies.join(', ')}.`
      : '',
    params.grade ? `Класс: ${clampString(params.grade, 40)} (${params.fgosLevel ?? 'ООО (5-9)'}).` : '',
    params.topic ? `Тема урока: «${clampString(params.topic, 300)}».` : '',
    params.durationMinutes ? `Длительность урока: ${params.durationMinutes} минут.` : '',
    params.level
      ? `Уровень изучения: ${params.level === 'advanced' ? 'Продвинутый (углублённый)' : 'Базовый'}.`
      : '',
    params.umk ? `УМК: ${clampString(params.umk, 300)}.` : '',
    params.inclusiveClass
      ? `Инклюзивный класс: ДА. Обязательно учитывай адаптацию заданий и поддержку учеников с ОВЗ. ${clampString(params.inclusiveNotes, 400)}`
      : '',
    params.includeFipi ? 'Обязательно учитывай требования и формат заданий кодификатора ФИПИ (ОГЭ/ЕГЭ).' : '',
    params.includeVpr ? 'Обязательно учитывай типовые задания и навыки ВПР.' : '',
    params.superObjective
      ? `Сверхзадача (воспитательный идеал): ${clampString(params.superObjective, 600)}`
      : '',
    paragraph
      ? `ОПОРА НА ПАРАГРАФ УЧЕБНИКА (строго опирайся на эти факты, термины и логику, не выдумывай противоречащие сведения):\n${paragraph}`
      : '',
    frp
      ? `ТРЕБОВАНИЯ РАБОЧЕЙ ПРОГРАММЫ / ФРП ПО ТЕМЕ (обязательно отрази в результатах и заданиях):\n${frp}`
      : '',
    values ? `ВОСПИТАТЕЛЬНЫЕ И ЦЕННОСТНЫЕ ОРИЕНТИРЫ УРОКА:\n${values}` : '',
    scopeLines,
    concept.problemQuestion ? `Проблемный вопрос урока: «${clampString(concept.problemQuestion, 300)}»` : '',
    concept.bigIdea ? `Большая идея (UbD): ${clampString(concept.bigIdea, 400)}` : '',
    approvedDecisions
      ? `РАНЕЕ СОГЛАСОВАННЫЕ ПЕДАГОГОМ РЕШЕНИЯ ПО ЭТАПАМ (уважай эти договорённости и не отменяй их без запроса):\n${approvedDecisions}`
      : '',
    '',
    '=== АКТИВНЫЕ МЕТОДИЧЕСКИЕ СКИЛЛЫ ПЛАТФОРМЫ (5 СЛОЁВ) ===',
    skillsBlock,
  ]
    .filter(Boolean)
    .join('\n');
}

function isTransientOverloadError(err: unknown): boolean {
  const status = (err as { status?: number })?.status;
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    status === 503 ||
    status === 500 ||
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('overloaded')
  );
}

function handleApiError(res: express.Response, err: unknown) {
  const status = (err as { status?: number })?.status ?? 500;
  const rawMessage = err instanceof Error ? err.message : 'Внутренняя ошибка сервера ИИ';
  console.error('[Техкарта AI API Error]:', rawMessage);

  if (
    status === 403 ||
    rawMessage.includes('API_KEY_INVALID') ||
    rawMessage.includes('PERMISSION_DENIED')
  ) {
    return res.status(403).json({
      error: 'Ошибка авторизации Gemini API. Проверьте ключ в панели Settings > Secrets.',
    });
  }
  if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return res.status(429).json({
      error: 'Превышен лимит запросов к Gemini API. Подождите немного и повторите попытку.',
    });
  }
  if (isTransientOverloadError(err)) {
    return res.status(503).json({
      error: 'Сервер Gemini временно перегружен. Подождите несколько секунд и повторите запрос.',
    });
  }
  return res.status(status >= 400 && status < 600 ? status : 500).json({
    error: rawMessage,
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'tehkarta-ai', normativeDbVersion: NORMATIVE_DB_VERSION });
  });

  // Ephemeral signed session token endpoint (stored in client JS memory only)
  app.get('/api/session', (_req, res) => {
    res.json(issueSessionToken());
  });

  // Protect all /api/ai/* routes: session token + rate limit + cost cap + server PII filter
  app.use('/api/ai', aiSecurityMiddleware);

  // =========================================================================
  // NEW 1: Normative Alignment Check (Local FOP/FRP DB first, then Grounding)
  // =========================================================================
  app.post('/api/ai/normative-check', async (req, res) => {
    try {
      const { subject, parameters, forceWebSearch } = req.body;
      const topic = clampString(parameters?.topic, 300);
      const grade = clampString(parameters?.grade, 30);
      const fgosLevel = (parameters?.fgosLevel || 'ООО (5-9)') as FgosLevel;

      if (!subject || !topic) {
        return res.status(400).json({ error: 'Укажите предмет и тему урока для нормативной сверки.' });
      }

      // 1) Check versioned local authoritative DB first (fast, deterministic, zero cost)
      if (!forceWebSearch) {
        const localHit = lookupLocalNormativeAlignment({
          subject,
          topic,
          grade,
          fgosLevel,
          includeFipi: parameters?.includeFipi,
          includeVpr: parameters?.includeVpr,
        });
        if (localHit) {
          return res.json({ normativeAlignment: localHit });
        }
      }

      // 2) Fallback: Two-Phase Google Search Grounding for current-year ФГОС/ФОП/ФРП/ФИПИ/ВПР
      const currentYear = new Date().getFullYear();
      const schoolYear = `${currentYear - 1}/${currentYear}`;
      const billed: AiUsageRecord[] = [];
      let groundedNotes = '';
      let groundedCitations: GroundingCitation[] = [];

      try {
        const phaseA = await runSearchGroundingPhase({
          endpoint: '/api/ai/normative-check',
          queryPrompt: [
            `Найди официальные требования ФГОС, ФОП, Федеральной рабочей программы (ФРП edsoo.ru) и кодификаторов ФИПИ (ОГЭ/ЕГЭ) / ВПР на ${schoolYear} учебный год для урока:`,
            `Предмет: ${subject}. Тема: «${topic}». Указанный учителем класс: ${grade || 'не указан'} (${fgosLevel}).`,
            'Определи: точный раздел ФРП, к какому классу тема относится по ФОП/ФРП, коды элементов содержания ФИПИ (если есть) и релевантные задания ВПР. Если тема относится к другому классу — отметь это уважительно, НЕ требуя жёсткого изменения.',
          ].join('\n'),
        });
        groundedNotes = phaseA.summaryText;
        groundedCitations = phaseA.citations;
        billed.push(phaseA.usage);
      } catch (groundingErr) {
        console.warn('[normative-check] Search grounding fallback:', groundingErr);
      }

      const phaseB = await generateJsonWithRetry<{
        standardName: string;
        documentVersion: string;
        schoolYear: string;
        frpSection: string;
        fopGrade: string;
        fipiCodes: string[];
        vprTasks: string[];
        notes: string;
      }>({
        endpoint: '/api/ai/normative-check',
        systemInstruction:
          'Ты — эксперт по ФГОС, ФОП, ФРП (edsoo.ru), кодификаторам ФИПИ и ВПР РФ. Заполни нормативный паспорт строго на основе найденных данных, не выдумывая несуществующих номеров приказов или кодов ФИПИ. Если точный код не найден, укажи это честно в notes.',
        prompt: [
          `Предмет: ${subject}. Тема: «${topic}». Выбранный учителем класс: ${grade || 'не указан'} (${fgosLevel}).`,
          `Учёт ФИПИ: ${parameters?.includeFipi ? 'Да' : 'Нет'}. Учёт ВПР: ${parameters?.includeVpr ? 'Да' : 'Нет'}.`,
          groundedNotes
            ? `ДАННЫЕ ВЕБ-ПОИСКА ПО ОФИЦИАЛЬНЫМ РЕЕСТРАМ:\n${clampString(groundedNotes, 12000)}`
            : 'Веб-поиск не вернул дополнительных данных — используй проверенные базовые знания ФОП РФ и честно пометь неопределённые пункты.',
        ].join('\n\n'),
        schema: {
          type: Type.OBJECT,
          properties: {
            standardName: { type: Type.STRING },
            documentVersion: { type: Type.STRING },
            schoolYear: { type: Type.STRING },
            frpSection: { type: Type.STRING },
            fopGrade: { type: Type.STRING },
            fipiCodes: { type: Type.ARRAY, items: { type: Type.STRING } },
            vprTasks: { type: Type.ARRAY, items: { type: Type.STRING } },
            notes: { type: Type.STRING },
          },
          required: [
            'standardName',
            'documentVersion',
            'schoolYear',
            'frpSection',
            'fopGrade',
            'fipiCodes',
            'vprTasks',
            'notes',
          ],
        },
      });
      billed.push(phaseB.usage);
      const totalUsage = mergeBilledUsageRecords(billed, '/api/ai/normative-check', PRIMARY_MODEL);
      recordSessionAiCost(req, totalUsage.estimatedCostUsd);

      const selNum = (grade.match(/\d+/) ?? [''])[0];
      const fopNum = ((phaseB.data.fopGrade || '').match(/\d+/) ?? [''])[0];
      const gradeMatches = !selNum || !fopNum || selNum === fopNum;

      const normativeAlignment: NormativeAlignment = {
        status: !gradeMatches
          ? 'dialogue_needed'
          : groundedCitations.length > 0
          ? 'verified_web'
          : 'needs_manual_check',
        standardName: clampString(phaseB.data.standardName, 240) || `ФГОС ${fgosLevel} · ФОП`,
        documentVersion: clampString(phaseB.data.documentVersion, 240) || `ФРП (${schoolYear})`,
        schoolYear: clampString(phaseB.data.schoolYear, 40) || schoolYear,
        frpSection: clampString(phaseB.data.frpSection, 600),
        fopGrade: clampString(phaseB.data.fopGrade, 30) || grade,
        gradeMatchStatus: gradeMatches ? 'match' : 'dialogue_needed',
        fipiCodes: (phaseB.data.fipiCodes ?? []).map((s) => clampString(s, 200)).filter(Boolean),
        vprTasks: (phaseB.data.vprTasks ?? []).map((s) => clampString(s, 200)).filter(Boolean),
        citations: groundedCitations
          .map((c) => ({ title: c.title, url: sanitizeCitationUrl(c.url) ?? '' }))
          .filter((c) => Boolean(c.url)),
        notes: clampString(phaseB.data.notes, 800),
        checkedAt: new Date().toISOString(),
      };

      res.json({ normativeAlignment, _usage: totalUsage });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // =========================================================================
  // NEW 2: Preliminary Subject Core & Content Scope (Step 2 — BEFORE Goals!)
  // =========================================================================
  app.post('/api/ai/content-scope', async (req, res) => {
    try {
      const {
        subject,
        agent,
        primaryTechnologyId,
        primaryTechnologyName,
        technologies,
        supportingTechnologyIds,
        parameters,
      } = req.body;
      if (!subject || !parameters?.topic) {
        return res.status(400).json({ error: 'Укажите предмет и тему урока для определения границ содержания.' });
      }

      const billed: AiUsageRecord[] = [];
      let groundedSummary = '';
      const hasParagraph = Boolean(clampString(parameters?.textbookParagraph, 50));

      // Clarification: if teacher didn't upload a textbook paragraph, run Google Search Grounding first!
      if (!hasParagraph) {
        try {
          const phaseA = await runSearchGroundingPhase({
            endpoint: '/api/ai/content-scope',
            queryPrompt: `Проверь точные научные/исторические факты, ключевые понятия, даты и персоналии школьной программы РФ по теме: «${parameters.topic}» (предмет: ${subject}, ${parameters.grade || '8'} класс). Перечисли кратко достоверные факты и укажи, какие смежные темы обычно изучаются на других уроках (чтобы не перегрузить 45 минут).`,
          });
          groundedSummary = phaseA.summaryText;
          billed.push(phaseA.usage);
        } catch (err) {
          console.warn('[content-scope] Grounding skipped:', err);
        }
      }

      const systemInstruction = buildPersonaSystemInstruction({
        subject,
        agent,
        primaryTechnologyId,
        primaryTechnologyName,
        technologies,
        supportingTechnologyIds,
        parameters,
        includeDesignSkillIds: ['lesson_concept_open_problem', 'honest_timing_and_ergonomics'],
      });

      const duration = Math.max(15, Math.min(180, Number(parameters?.durationMinutes) || 45));
      const { data: contentScope, usage } = await generateJsonWithRetry({
        endpoint: '/api/ai/content-scope',
        systemInstruction,
        prompt: [
          `Определи предварительное предметное ядро и реалистичные ГРАНИЦЫ СОДЕРЖАНИЯ для урока длительностью ${duration} минут (до формулирования окончательных целей и критериев).`,
          `Предмет: ${subject}. Тема: «${parameters.topic}» (${parameters.grade || '8'} класс, уровень: ${parameters.level === 'advanced' ? 'углублённый' : 'базовый'}).`,
          groundedSummary
            ? `ПРОВЕРЕННАЯ СПРАВКА (ВЕБ-ПОИСК):\n${clampString(groundedSummary, 10000)}`
            : '',
          'Сформируй JSON строго с 5 полями:',
          '1) includedConcepts: 3–6 ключевых понятий/терминов, которые РЕАЛЬНО освоить за отведённое время;',
          '2) includedFactsOrDates: 3–6 достоверных ключевых фактов, дат, законов или формул (без анахронизмов);',
          '3) includedPersonalities: ключевые учёные/исторические деятели/авторы (или пустой массив, если неприменимо);',
          '4) excludedOutOfScope: 2–4 смежных подтемы/детали, которые мы ОСОЗНАННО выносим за рамки данного урока (на следующий урок или д/з), чтобы избежать перегрузки 45 минут;',
          '5) scopeNotes: 1–2 предложения — методическое обоснование выбранных границ содержания.',
        ]
          .filter(Boolean)
          .join('\n\n'),
        schema: {
          type: Type.OBJECT,
          properties: {
            includedConcepts: { type: Type.ARRAY, items: { type: Type.STRING } },
            includedFactsOrDates: { type: Type.ARRAY, items: { type: Type.STRING } },
            includedPersonalities: { type: Type.ARRAY, items: { type: Type.STRING } },
            excludedOutOfScope: { type: Type.ARRAY, items: { type: Type.STRING } },
            scopeNotes: { type: Type.STRING },
          },
          required: [
            'includedConcepts',
            'includedFactsOrDates',
            'includedPersonalities',
            'excludedOutOfScope',
            'scopeNotes',
          ],
        },
        validate: validateContentScopeResponse,
      });

      billed.push(usage);
      const totalUsage = mergeBilledUsageRecords(billed, '/api/ai/content-scope', PRIMARY_MODEL);
      recordSessionAiCost(req, totalUsage.estimatedCostUsd);
      res.json({ contentScope, _usage: totalUsage });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // =========================================================================
  // NEW 3: Extended Backward Design (Step 3 — BEFORE Scenario!)
  // =========================================================================
  app.post('/api/ai/backward-design', async (req, res) => {
    try {
      const {
        subject,
        agent,
        primaryTechnologyId,
        primaryTechnologyName,
        technologies,
        supportingTechnologyIds,
        parameters,
        concept,
        goals,
        contentScope,
        learningOutcomes,
        approvedDecisions,
      } = req.body;
      if (!subject || !parameters?.topic) {
        return res.status(400).json({ error: 'Сначала заполните предмет, тему и цели урока.' });
      }

      const systemInstruction = buildPersonaSystemInstruction({
        subject,
        agent,
        primaryTechnologyId,
        primaryTechnologyName,
        technologies,
        supportingTechnologyIds,
        parameters,
        concept,
        contentScope,
        approvedDecisions,
        includeDesignSkillIds: ['ubd_backward_design_extended', 'lesson_concept_open_problem'],
      });

      const outcomesList = Array.isArray(learningOutcomes) && learningOutcomes.length > 0
        ? learningOutcomes
            .map(
              (o: { id: string; text: string; priority?: string }) =>
                `  - ${o.id} [${o.priority === 'priority' ? 'ПРИОРИТЕТНЫЙ' : 'сопутствующий'}]: ${o.text}`
            )
            .join('\n')
        : (goals?.subjectResults ?? []).map((r: string, i: number) => `  - R${i + 1}: ${r}`).join('\n');

      const { data, usage } = await generateJsonWithRetry({
        endpoint: '/api/ai/backward-design',
        systemInstruction,
        thinkingMode: 'deep',
        prompt: [
          'Спроектируй РАСШИРЕННЫЙ ОБРАТНЫЙ ДИЗАЙН (UbD + формирующее оценивание) ДО написания сценария этапов урока.',
          `Главная цель урока: ${goals?.mainGoal || '—'}`,
          `Проблемный вопрос: ${concept?.problemQuestion || '—'}`,
          `Планируемые результаты (используй ТОЧНО эти ID в outcomeIds):\n${outcomesList || '  - R1: Освоение ключевых понятий темы'}`,
          '',
          'Обязательные элементы ответа:',
          '1) entryDiagnostic: короткая (2–4 мин) исходная диагностика в начале урока (prompt — конкретное задание/вопрос ученикам, expectedSignals — по каким ответам видно пробелы, minutes, outcomeIds, remediationHint — что сделать учителю, если класс не справился);',
          '2) learningEvidences (2–3 шт., id: "E1", "E2"...): конкретные наблюдаемые продукты ученика, доказывающие достижение приоритетных результатов (productTitle, cognitiveAction, description, outcomeIds);',
          '3) criteria (3–4 критерия оценивания, id: "C1", "C2"...): ОБЯЗАТЕЛЬНО привязаны к конкретному оцениваемому продукту (assessedProduct), outcomeIds, evidenceId, и содержат ВСЕ 4 уровня дескрипторов: levelHigh (макс. балл), levelMedium, levelLow и levelZero (ЧЁТКОЕ описание 0 баллов — когда критерий не выполнен);',
          '4) formativeCheckpoints (2–3 точки промежуточного формирующего оценивания по ходу урока, id: "CP1", "CP2"...): checkMethod, successIndicator, adjustmentTrigger (при каком сигнале включать адаптивную ветвь / поддержку), outcomeIds.',
          'КРИТИЧЕСКИ ВАЖНО: оценивай качество аргументации и интеллектуальное действие ученика, а НЕ совпадение с единственным «правильным» идеологическим выводом.',
        ].join('\n'),
        schema: {
          type: Type.OBJECT,
          properties: {
            entryDiagnostic: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                outcomeIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                prompt: { type: Type.STRING },
                expectedSignals: { type: Type.STRING },
                minutes: { type: Type.INTEGER },
                remediationHint: { type: Type.STRING },
              },
              required: ['id', 'outcomeIds', 'prompt', 'expectedSignals', 'minutes', 'remediationHint'],
            },
            learningEvidences: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  outcomeIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                  productTitle: { type: Type.STRING },
                  cognitiveAction: { type: Type.STRING },
                  description: { type: Type.STRING },
                },
                required: ['id', 'outcomeIds', 'productTitle', 'cognitiveAction', 'description'],
              },
            },
            criteria: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  criterion: { type: Type.STRING },
                  assessedProduct: { type: Type.STRING },
                  outcomeIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                  evidenceId: { type: Type.STRING },
                  levelHigh: { type: Type.STRING },
                  levelMedium: { type: Type.STRING },
                  levelLow: { type: Type.STRING },
                  levelZero: { type: Type.STRING },
                  maxPoints: { type: Type.INTEGER },
                },
                required: [
                  'id',
                  'criterion',
                  'assessedProduct',
                  'outcomeIds',
                  'evidenceId',
                  'levelHigh',
                  'levelMedium',
                  'levelLow',
                  'levelZero',
                  'maxPoints',
                ],
              },
            },
            formativeCheckpoints: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  outcomeIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                  checkMethod: { type: Type.STRING },
                  successIndicator: { type: Type.STRING },
                  adjustmentTrigger: { type: Type.STRING },
                },
                required: ['id', 'outcomeIds', 'checkMethod', 'successIndicator', 'adjustmentTrigger'],
              },
            },
          },
          required: ['entryDiagnostic', 'learningEvidences', 'criteria', 'formativeCheckpoints'],
        },
        validate: validateBackwardDesignResponse,
      });

      recordSessionAiCost(req, usage.estimatedCostUsd);
      res.json({ ...data, _usage: usage });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // =========================================================================
  // NEW 4: Fragment-Level Claim Verification (Clarification #4)
  // =========================================================================
  app.post('/api/ai/verify-claims', async (req, res) => {
    try {
      const { subject, parameters, subjectContent, claims } = req.body;
      if (!subject || !parameters?.topic) {
        return res.status(400).json({ error: 'Укажите предмет и тему для верификации фактов.' });
      }

      const claimsToCheck: string[] = Array.isArray(claims) && claims.length > 0
        ? claims.map((c: unknown) => clampString(c, 300)).filter(Boolean).slice(0, 10)
        : [
            ...(subjectContent?.keyDates ?? []),
            ...(subjectContent?.keyPersonalities ?? []),
            ...(subjectContent?.keyConcepts ?? []),
          ]
            .map((c: unknown) => clampString(c, 300))
            .filter(Boolean)
            .slice(0, 8);

      if (claimsToCheck.length === 0) {
        return res.status(400).json({ error: 'Нет утверждений, дат или понятий для проверки.' });
      }

      const paragraph = clampString(parameters?.textbookParagraph, 18000);
      const billed: AiUsageRecord[] = [];
      let groundedText = '';
      let citations: GroundingCitation[] = [];

      // Always ground externally if no textbook paragraph or to double-check historical/scientific facts
      if (!paragraph || claimsToCheck.length > 0) {
        try {
          const phaseA = await runSearchGroundingPhase({
            endpoint: '/api/ai/verify-claims',
            queryPrompt: [
              `Проверь достоверность каждого из следующих утверждений/фактов по теме «${parameters.topic}» (${subject}, ${parameters.grade || ''} класс) по авторитетным источникам (БРЭ, энциклопедии, научные и официальные образовательные порталы).`,
              'Для каждого пункта приведи ТОЧНЫЙ короткий фрагмент/цитату из источника, название источника и явный вердикт (подтверждено фрагментом / частично / опровергнуто / спорно / не найдено).',
              'Утверждения для проверки:',
              ...claimsToCheck.map((c, i) => `${i + 1}. ${c}`),
            ].join('\n'),
          });
          groundedText = phaseA.summaryText;
          citations = phaseA.citations;
          billed.push(phaseA.usage);
        } catch (err) {
          console.warn('[verify-claims] Grounding error:', err);
        }
      }

      const { data: evidenceRecords, usage } = await generateJsonWithRetry({
        endpoint: '/api/ai/verify-claims',
        systemInstruction: [
          'Ты — строгий фактчекер и источниковед. Твоя задача — сопоставить каждое утверждение с КОНКРЕТНЫМ текстовым фрагментом источника.',
          'КРИТИЧЕСКОЕ ПРАВИЛО: НИКОГДА не ставь verificationStatus = "supported" и matchedFragmentVerified = true только из-за наличия ссылки! Статус "supported" допустим ТОЛЬКО если в предоставленном параграфе учебника или тексте поиска есть конкретный подтверждающий фрагмент (sourceExcerpt >= 12 символов), точно соответствующий дате, имени и сути утверждения.',
          'Если фрагмент противоречит утверждению — ставь "contradicted". Если источник спорный — "disputed". Если прямого фрагмента нет — "unverified" и matchedFragmentVerified = false.',
        ].join('\n'),
        prompt: [
          'УТВЕРЖДЕНИЯ ДЛЯ ПРОВЕРКИ:',
          ...claimsToCheck.map((c, i) => `${i + 1}. ${c}`),
          paragraph ? `\nПАРАГРАФ УЧЕБНИКА УЧИТЕЛЯ:\n${paragraph}` : '',
          groundedText ? `\nРЕЗУЛЬТАТЫ ВЕБ-ПОИСКА С ФРАГМЕНТАМИ:\n${clampString(groundedText, 12000)}` : '',
          citations.length > 0
            ? `\nНАЙДЕННЫЕ ССЫЛКИ (используй только эти URL):\n${citations.map((c) => `- ${c.title}: ${c.url}`).join('\n')}`
            : '',
        ]
          .filter(Boolean)
          .join('\n'),
        schema: {
          type: Type.OBJECT,
          properties: {
            evidenceRecords: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  claim: { type: Type.STRING },
                  sourceId: { type: Type.STRING },
                  sourceAttribution: { type: Type.STRING },
                  sourceExcerpt: { type: Type.STRING },
                  pageOrSection: { type: Type.STRING },
                  url: { type: Type.STRING },
                  matchedFragmentVerified: { type: Type.BOOLEAN },
                  verificationStatus: { type: Type.STRING },
                },
                required: [
                  'id',
                  'claim',
                  'sourceId',
                  'sourceAttribution',
                  'sourceExcerpt',
                  'matchedFragmentVerified',
                  'verificationStatus',
                ],
              },
            },
          },
          required: ['evidenceRecords'],
        },
        validate: validateEvidenceRecordsResponse,
      });

      billed.push(usage);
      const totalUsage = mergeBilledUsageRecords(billed, '/api/ai/verify-claims', PRIMARY_MODEL);
      recordSessionAiCost(req, totalUsage.estimatedCostUsd);

      const safeRecords = evidenceRecords.map((r) => ({
        ...r,
        url: r.url ? sanitizeCitationUrl(r.url) ?? undefined : undefined,
      }));
      res.json({ evidenceRecords: safeRecords, _usage: totalUsage });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // =========================================================================
  // NEW 5: Recommend Pedagogical Technologies (All 11 primary + 13 supporting)
  // =========================================================================
  app.post('/api/ai/recommend-technologies', async (req, res) => {
    try {
      const { subject, agent, parameters } = req.body;
      if (!subject) {
        return res.status(400).json({ error: 'Сначала выберите учебный предмет.' });
      }

      const primaryCatalog = PRIMARY_TECHNOLOGY_MODELS.map(
        (m) => `- id: "${m.id}" — ${m.name} (${m.bestFor})`
      ).join('\n');
      const supportingCatalog = PEDAGOGICAL_TECHNOLOGIES.map(
        (t) => `- id: "${t.id}" — ${t.name} (${t.description})`
      ).join('\n');

      const { data: recommendation, usage } = await generateJsonWithRetry({
        endpoint: '/api/ai/recommend-technologies',
        systemInstruction:
          'Ты — методист-архитектор. Подбери методически совместимую связку: 1 ведущую технологию и 1–2 дополнительные технологии (не перегружая урок в 45 минут), а также честно укажи 2–3 технологии, которые НЕ подходят к этой теме/классу и почему (excludedWithReason).',
        prompt: [
          `Предмет: ${subject}.`,
          `Класс: ${parameters?.grade || '8'} (${parameters?.fgosLevel || 'ООО (5-9)'}), длительность: ${parameters?.durationMinutes || 45} мин, уровень: ${parameters?.level === 'advanced' ? 'углублённый' : 'базовый'}.`,
          `Тема урока: «${parameters?.topic || 'общая тема курса'}».`,
          `Профиль учителя: стиль=${agent?.style || 'constructivist'}, фокус=${agent?.focus || 'engagement'}.`,
          '',
          `ДОСТУПНЫЕ ВЕДУЩИЕ ТЕХНОЛОГИИ (верни точный id в recommendedPrimaryId):\n${primaryCatalog}`,
          '',
          `ДОСТУПНЫЕ ДОПОЛНИТЕЛЬНЫЕ ТЕХНОЛОГИИ (верни 1–2 точных id в recommendedSupportingIds):\n${supportingCatalog}`,
        ].join('\n'),
        schema: {
          type: Type.OBJECT,
          properties: {
            recommendedPrimaryId: { type: Type.STRING },
            recommendedSupportingIds: { type: Type.ARRAY, items: { type: Type.STRING } },
            excludedWithReason: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  technologyName: { type: Type.STRING },
                  reason: { type: Type.STRING },
                },
                required: ['technologyName', 'reason'],
              },
            },
            rationale: { type: Type.STRING },
          },
          required: [
            'recommendedPrimaryId',
            'recommendedSupportingIds',
            'excludedWithReason',
            'rationale',
          ],
        },
        validate: validateTechnologyRecommendationResponse,
      });

      recordSessionAiCost(req, usage.estimatedCostUsd);
      res.json({ recommendation, _usage: usage });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // =========================================================================
  // NEW 6: Lesson Rehearsal Simulator («Репетиция урока» — 4 scenarios)
  // =========================================================================
  app.post('/api/ai/rehearsal', async (req, res) => {
    try {
      const {
        subject,
        agent,
        primaryTechnologyId,
        primaryTechnologyName,
        technologies,
        supportingTechnologyIds,
        parameters,
        concept,
        goals,
        stages,
        learningActivities,
        classroomProfile,
      } = req.body;
      if (!subject || !parameters?.topic) {
        return res.status(400).json({ error: 'Сначала заполните предмет и тему урока.' });
      }

      const systemInstruction = buildPersonaSystemInstruction({
        subject,
        agent,
        primaryTechnologyId,
        primaryTechnologyName,
        technologies,
        supportingTechnologyIds,
        parameters,
        concept,
      });

      const stagesDigest = (stages ?? [])
        .map(
          (s: { title: string; durationMinutes: number; studentActivity: string }, idx: number) =>
            `  ${idx + 1}. ${s.title} (${s.durationMinutes} мин): ${clampString(s.studentActivity, 250)}`
        )
        .join('\n');

      const { data: rehearsal, usage } = await generateJsonWithRetry({
        endpoint: '/api/ai/rehearsal',
        systemInstruction,
        thinkingMode: 'deep',
        prompt: [
          'Проведи практическую СИМУЛЯЦИЮ «РЕПЕТИЦИЯ УРОКА» перед выходом учителя в класс.',
          `Главная цель: ${goals?.mainGoal || '—'}`,
          `Проблемный вопрос: ${concept?.problemQuestion || '—'}`,
          classroomProfile
            ? `Обезличенный профиль класса: ${classroomProfile.label} (${classroomProfile.grade}), темп: ${classroomProfile.readingPace}, мотивация: ${classroomProfile.motivationLevel}, заметки: ${classroomProfile.notes || '—'}`
            : '',
          `Ход урока:\n${stagesDigest || 'Этапы не детализированы'}`,
          Array.isArray(learningActivities) && learningActivities.length > 0
            ? `Активностей в сценарии: ${learningActivities.length}`
            : '',
          '',
          'Сгенерируй ровно 4 реалистичных сценария (scenarios) с точными id:',
          '1) id: "fast_grasp" — Сильные/быстрые ученики быстро решили задачу и теряют фокус;',
          '2) id: "struggling" — Часть класса застряла на ключевом понятии или источнике;',
          '3) id: "alternative_hypothesis" — Ученики выдвинули неожиданную, но разумную альтернативную версию ответа;',
          '4) id: "time_shortage" — Обсуждение затянулось, до звонка осталось на 7 минут меньше запланированного.',
          'Для каждого сценария дай: title, studentReaction (живые реплики/поведение класса), teacherResponse (конкретный ход учителя), guidingQuestions (2–3 наводящих вопроса), scaffoldOrExtension (конкретная опора или усложнение).',
          'Также укажи commonMisconceptions (3–4 типичных заблуждения учеников по теме) и timingRiskNote (где наиболее вероятен срыв хронометража).',
        ]
          .filter(Boolean)
          .join('\n'),
        schema: {
          type: Type.OBJECT,
          properties: {
            scenarios: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  title: { type: Type.STRING },
                  studentReaction: { type: Type.STRING },
                  teacherResponse: { type: Type.STRING },
                  guidingQuestions: { type: Type.ARRAY, items: { type: Type.STRING } },
                  scaffoldOrExtension: { type: Type.STRING },
                },
                required: [
                  'id',
                  'title',
                  'studentReaction',
                  'teacherResponse',
                  'guidingQuestions',
                  'scaffoldOrExtension',
                ],
              },
            },
            commonMisconceptions: { type: Type.ARRAY, items: { type: Type.STRING } },
            timingRiskNote: { type: Type.STRING },
          },
          required: ['scenarios', 'commonMisconceptions', 'timingRiskNote'],
        },
        validate: validateRehearsalResponse,
      });

      recordSessionAiCost(req, usage.estimatedCostUsd);
      res.json({ rehearsal, _usage: usage });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 1. Generate Super-Objective (Сверхзадача / Воспитательный идеал)
  app.post('/api/ai/super-objective', async (req, res) => {
    try {
      const {
        subject,
        agent,
        primaryTechnologyId,
        primaryTechnologyName,
        technologies,
        supportingTechnologyIds,
        parameters,
      } = req.body;
      if (!subject || !parameters?.topic) {
        return res.status(400).json({ error: 'Укажите предмет и тему урока для генерации сверхзадачи.' });
      }
      const systemInstruction =
        buildPersonaSystemInstruction({
          subject,
          agent,
          primaryTechnologyId,
          primaryTechnologyName,
          technologies,
          supportingTechnologyIds,
          parameters,
        }) +
        '\n\n' +
        getExpertModeById('goal_setting').systemRubric;
      const { data, usage } = await generateJsonWithRetry<{ superObjective: string; rationale: string }>({
        endpoint: '/api/ai/super-objective',
        systemInstruction,
        prompt: [
          'Сформулируй сильную, глубокую и человечную Сверхзадачу (воспитательный идеал) этого урока (1–2 ёмких предложения) и краткое методическое пояснение (1 предложение), почему она усиливает урок.',
          'Опирайся на традиционные российские духовно-нравственные ценности (ФОП РФ, Указ Президента РФ № 809) и на указанные учителем ценностные ориентиры, избегая казённых штампов.',
        ].join('\n'),
        schema: {
          type: Type.OBJECT,
          properties: {
            superObjective: { type: Type.STRING },
            rationale: { type: Type.STRING },
          },
          required: ['superObjective', 'rationale'],
        },
      });
      recordSessionAiCost(req, usage.estimatedCostUsd);
      res.json({
        superObjective: clampString(data.superObjective, 1000),
        rationale: clampString(data.rationale, 600),
        _usage: usage,
      });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 2. Generate UbD Lesson Concept + Goals & Planned FGOS Results (respecting ContentScope + Open Problem Goal)
  app.post('/api/ai/goals', async (req, res) => {
    try {
      const {
        subject,
        agent,
        primaryTechnologyId,
        primaryTechnologyName,
        technologies,
        supportingTechnologyIds,
        parameters,
        contentScope,
        approvedDecisions,
      } = req.body;
      if (!subject || !parameters?.topic) {
        return res.status(400).json({ error: 'Сначала заполните предмет и тему урока.' });
      }
      const systemInstruction =
        buildPersonaSystemInstruction({
          subject,
          agent,
          primaryTechnologyId,
          primaryTechnologyName,
          technologies,
          supportingTechnologyIds,
          parameters,
          contentScope,
          approvedDecisions,
          includeDesignSkillIds: ['lesson_concept_open_problem', 'ubd_backward_design_extended'],
        }) +
        '\n\n' +
        getExpertModeById('goal_setting').systemRubric;

      const { data: validated, usage } = await generateJsonWithRetry({
        endpoint: '/api/ai/goals',
        systemInstruction,
        prompt: [
          'Спроектируй единое целевое и концептуальное ядро урока в логике Understanding by Design (UbD) + ФГОС/ФОП РФ:',
          '1) concept (концепция UbD):',
          '   - lessonMetaphor: яркая, но естественная для данного предмета метафора или учебная аналогия;',
          '   - mainConflict: ключевое научное/историческое/практическое противоречие темы;',
          '   - problemQuestion: главный ОТКРЫТЫЙ проблемный вопрос урока (допускающий аргументированные альтернативные позиции);',
          '   - bigIdea: большая переносимая идея, которую ученик унесёт за пределы урока.',
          '2) goals (ФГОС):',
          '   - mainGoal: главная диагностируемая SMART-цель. КРИТИЧЕСКИ ВАЖНО: в проблемном/исследовательском/ТРИЗ-уроке НЕ предрешай единственный вывод (не пиши «доказать, что…»); цель должна описывать интеллектуальное действие ученика и аргументацию на основе фактов;',
          '   - educationalTask, developmentalTask, upbringingTask;',
          '   - subjectResults (2–4 чётких, достижимых за 45 минут предметных результата; не включай понятия, вынесенные за рамки урока на Шаге 2);',
          '   - cognitiveUud (2–3), regulatoryUud (1–2), communicativeUud (1–2), personalResults (1–2).',
        ].join('\n'),
        schema: {
          type: Type.OBJECT,
          properties: {
            concept: {
              type: Type.OBJECT,
              properties: {
                lessonMetaphor: { type: Type.STRING },
                mainConflict: { type: Type.STRING },
                problemQuestion: { type: Type.STRING },
                bigIdea: { type: Type.STRING },
              },
              required: ['lessonMetaphor', 'mainConflict', 'problemQuestion', 'bigIdea'],
            },
            goals: {
              type: Type.OBJECT,
              properties: {
                mainGoal: { type: Type.STRING },
                educationalTask: { type: Type.STRING },
                developmentalTask: { type: Type.STRING },
                upbringingTask: { type: Type.STRING },
                subjectResults: { type: Type.ARRAY, items: { type: Type.STRING } },
                cognitiveUud: { type: Type.ARRAY, items: { type: Type.STRING } },
                regulatoryUud: { type: Type.ARRAY, items: { type: Type.STRING } },
                communicativeUud: { type: Type.ARRAY, items: { type: Type.STRING } },
                personalResults: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: [
                'mainGoal',
                'educationalTask',
                'developmentalTask',
                'upbringingTask',
                'subjectResults',
                'cognitiveUud',
                'regulatoryUud',
                'communicativeUud',
                'personalResults',
              ],
            },
          },
          required: ['concept', 'goals'],
        },
        validate: validateGoalsResponse,
      });
      recordSessionAiCost(req, usage.estimatedCostUsd);
      res.json({ ...validated, _usage: usage });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 2b. Generate Dedicated Subject Content Core (with conditional Google Search Grounding)
  app.post('/api/ai/subject-content', async (req, res) => {
    try {
      const {
        subject,
        agent,
        primaryTechnologyId,
        primaryTechnologyName,
        technologies,
        supportingTechnologyIds,
        parameters,
        concept,
        goals,
        contentScope,
        approvedDecisions,
      } = req.body;
      if (!subject || !parameters?.topic) {
        return res.status(400).json({ error: 'Укажите предмет и тему урока для генерации содержания.' });
      }

      const billed: AiUsageRecord[] = [];
      let groundedSummary = '';
      const hasParagraph = Boolean(clampString(parameters?.textbookParagraph, 50));

      if (!hasParagraph) {
        try {
          const phaseA = await runSearchGroundingPhase({
            endpoint: '/api/ai/subject-content',
            queryPrompt: `Собери научно достоверные факты, точные даты/формулы, ключевые понятия и персоналии по теме «${parameters.topic}» (${subject}, ${parameters.grade || '8'} класс) для школьного урока по ФОП РФ. Проверь отсутствие анахронизмов и типичных ошибок.`,
          });
          groundedSummary = phaseA.summaryText;
          billed.push(phaseA.usage);
        } catch (err) {
          console.warn('[subject-content] Grounding skipped:', err);
        }
      }

      const systemInstruction =
        buildPersonaSystemInstruction({
          subject,
          agent,
          primaryTechnologyId,
          primaryTechnologyName,
          technologies,
          supportingTechnologyIds,
          parameters,
          concept,
          contentScope,
          approvedDecisions,
        }) +
        '\n\n' +
        getExpertModeById('subject_expert').systemRubric;

      const { data: validated, usage } = await generateJsonWithRetry({
        endpoint: '/api/ai/subject-content',
        systemInstruction,
        prompt: [
          `Предмет: ${subject}. Тема урока: «${parameters.topic}» (${parameters.grade || '8'} класс).`,
          goals?.mainGoal ? `Цель урока: ${goals.mainGoal}` : '',
          (goals?.subjectResults ?? []).length > 0
            ? `Предметные результаты: ${(goals.subjectResults ?? []).join('; ')}`
            : '',
          groundedSummary
            ? `ПРОВЕРЕННЫЕ ФАКТЫ (ВЕБ-ПОИСК — строго опирайся на них):\n${clampString(groundedSummary, 10000)}`
            : '',
          'Сформируй академически точное и научно достоверное предметное ядро урока (строго в рамках границ содержания Шага 2):',
          '1) keyConcepts (непустой массив): ключевые термины/понятия темы;',
          '2) keyPersonalities: значимые учёные/исторические деятели/авторы (или пустой массив, если неприменимо);',
          '3) keyDates: ключевые даты, формулы, законы, правила или этапы процесса (без анахронизмов);',
          '4) lessonPlanOutline (непустой массив): логически выстроенные пункты плана изучения предметного содержания;',
          '5) validatorNotes: методические предупреждения (типичные ошибки учеников, терминологические ловушки ФИПИ/ВПР, границы материала по возрасту).',
        ]
          .filter(Boolean)
          .join('\n'),
        schema: {
          type: Type.OBJECT,
          properties: {
            keyConcepts: { type: Type.ARRAY, items: { type: Type.STRING } },
            keyPersonalities: { type: Type.ARRAY, items: { type: Type.STRING } },
            keyDates: { type: Type.ARRAY, items: { type: Type.STRING } },
            lessonPlanOutline: { type: Type.ARRAY, items: { type: Type.STRING } },
            validatorNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: [
            'keyConcepts',
            'keyPersonalities',
            'keyDates',
            'lessonPlanOutline',
            'validatorNotes',
          ],
        },
        validate: validateSubjectContentResponse,
      });

      billed.push(usage);
      const totalUsage = mergeBilledUsageRecords(billed, '/api/ai/subject-content', PRIMARY_MODEL);
      recordSessionAiCost(req, totalUsage.estimatedCostUsd);
      res.json({ ...validated, _usage: totalUsage });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 3. Generate Methods, Detailed Lesson Plan, LearningActivities & AdaptiveBranches
  app.post('/api/ai/content', async (req, res) => {
    try {
      const {
        subject,
        agent,
        primaryTechnology,
        technologies,
        technologyNames,
        parameters,
        concept,
        goals,
        contentScope,
        backwardDesign,
        learningOutcomes,
        classOrganization,
        subjectContent,
        selectedMethods,
        activeFindings,
        approvedDecisions,
      } = req.body;
      const duration = Math.max(15, Math.min(180, Number(parameters?.durationMinutes) || 45));
      const techMechanism = getTechnologyMechanismGuide(
        primaryTechnology?.id ?? primaryTechnology?.name
      );
      const systemInstruction = [
        buildPersonaSystemInstruction({
          subject,
          agent,
          primaryTechnologyId: primaryTechnology?.id,
          primaryTechnologyName: primaryTechnology?.name,
          technologies: technologyNames ?? technologies,
          supportingTechnologyIds: technologies,
          parameters,
          concept,
          contentScope,
          approvedDecisions,
          includeDesignSkillIds: ['honest_timing_and_ergonomics', 'ubd_backward_design_extended'],
        }),
        getExpertModeById('tech_expert').systemRubric,
        techMechanism,
        getExpertModeById('organization_expert').systemRubric,
      ]
        .filter(Boolean)
        .join('\n\n');

      const canonicalLines = Array.isArray(primaryTechnology?.canonicalStages)
        ? primaryTechnology.canonicalStages
            .map(
              (s: { title: string; purpose: string }, idx: number) =>
                `  ${idx + 1}) ${s.title} — ${s.purpose}`
            )
            .join('\n')
        : '';

      const selectedMethodsLines =
        Array.isArray(selectedMethods) && selectedMethods.length > 0
          ? selectedMethods
              .map(
                (m: { name: string; stageHint?: string; description?: string }) =>
                  `  - «${m.name}» (${m.stageHint || 'этап на усмотрение'}): ${m.description || ''}`
              )
              .join('\n')
          : '';

      const findingsLines =
        Array.isArray(activeFindings) && activeFindings.length > 0
          ? activeFindings
              .map(
                (f: {
                  name: string;
                  technologyTag: string;
                  stageHint: string;
                  description: string;
                  applicationCondition: string;
                }) =>
                  `  - «${f.name}» [${f.technologyTag}, этап: ${f.stageHint}]: ${f.description} (Условие применения: ${f.applicationCondition})`
              )
              .join('\n')
          : '';

      const outcomeLines =
        Array.isArray(learningOutcomes) && learningOutcomes.length > 0
          ? learningOutcomes
              .map(
                (o: { id: string; text: string; priority?: string }) =>
                  `  - ${o.id} [${o.priority === 'priority' ? 'ПРИОРИТЕТ' : 'доп'}]: ${o.text}`
              )
              .join('\n')
          : '';

      const bdLines = backwardDesign
        ? [
            backwardDesign.entryDiagnostic?.prompt
              ? `Входная диагностика (${backwardDesign.entryDiagnostic.minutes ?? 3} мин): ${backwardDesign.entryDiagnostic.prompt}`
              : '',
            Array.isArray(backwardDesign.learningEvidences) && backwardDesign.learningEvidences.length > 0
              ? `Запланированные доказательства обучения: ${backwardDesign.learningEvidences
                  .map((e: { id: string; productTitle: string }) => `${e.id}: ${e.productTitle}`)
                  .join('; ')}`
              : '',
            Array.isArray(backwardDesign.formativeCheckpoints) &&
            backwardDesign.formativeCheckpoints.length > 0
              ? `Точки формирующего оценивания: ${backwardDesign.formativeCheckpoints
                  .map((cp: { id: string; checkMethod: string }) => `${cp.id}: ${cp.checkMethod}`)
                  .join('; ')}`
              : '',
          ]
            .filter(Boolean)
            .join('\n')
        : '';

      const orgLine = classOrganization
        ? `Единая модель организации класса (НЕ противоречь ей в этапах!): формат=${classOrganization.groupingFormat}, групп=${classOrganization.groupCount ?? '—'}, размер группы=${classOrganization.groupSize ?? '—'}, роли: ${(classOrganization.roles ?? []).join(', ') || '—'}.`
        : '';

      const prompt = [
        `Главная цель урока: ${goals?.mainGoal || 'Определяется по теме урока'}.`,
        outcomeLines ? `Целевые результаты с ID (используй эти ID в outcomeIds):\n${outcomeLines}` : '',
        `Предметные результаты: ${(goals?.subjectResults ?? []).join('; ')}.`,
        goals?.cognitiveUud?.length ? `Познавательные УУД: ${goals.cognitiveUud.join('; ')}.` : '',
        goals?.regulatoryUud?.length ? `Регулятивные УУД: ${goals.regulatoryUud.join('; ')}.` : '',
        goals?.communicativeUud?.length ? `Коммуникативные УУД: ${goals.communicativeUud.join('; ')}.` : '',
        bdLines ? `ОБРАТНЫЙ ДИЗАЙН (ОБЯЗАТЕЛЬНО встрой в этапы и активности):\n${bdLines}` : '',
        orgLine,
        subjectContent?.keyConcepts?.length
          ? `Ключевые понятия предметного ядра: ${subjectContent.keyConcepts.join(', ')}.`
          : '',
        subjectContent?.keyDates?.length
          ? `Ключевые даты / законы / формулы: ${subjectContent.keyDates.join('; ')}.`
          : '',
        subjectContent?.lessonPlanOutline?.length
          ? `План предметного содержания: ${subjectContent.lessonPlanOutline.join(' | ')}.`
          : '',
        `Дополнительные технологии: ${JSON.stringify(
          (technologies ?? []).map((id: string, i: number) => ({ id, name: technologyNames?.[i] ?? id }))
        )}.`,
        selectedMethodsLines
          ? `УЖЕ ВЫБРАННЫЕ УЧИТЕЛЕМ МЕТОДЫ И ПРИЁМЫ (сохрани и встрой):\n${selectedMethodsLines}`
          : '',
        canonicalLines
          ? `ОБЯЗАТЕЛЬНАЯ СТРУКТУРА ЭТАПОВ ведущей технологии «${primaryTechnology.name}»:\n${canonicalLines}`
          : 'Составь 6 логических этапов урока по ФГОС.',
        findingsLines ? `ПЕРСОНАЛЬНЫЕ НАХОДКИ УЧИТЕЛЯ:\n${findingsLines}` : '',
        '',
        'Верни JSON с 4 полями:',
        '1) methods: 3–5 конкретных приёмов;',
        `2) stages: детализированные этапы (id: "st-1", "st-2"...), сумма durationMinutes = ${duration} мин с учётом реалистичного времени на оргмомент, переходы, чтение источников и рефлексию;`,
        '3) learningActivities: атомарные учебные активности (id: "act-1", "act-2"...), каждая привязана к stageId, с указанием kind ("organization" | "instruction" | "diagnostic" | "source_study" | "discussion" | "practice" | "feedback" | "reflection" | "reserve"), minutes, teacherAction, studentCognitiveAction, workForm, outcomeIds, evidenceIds, criterionIds, branchType ("core" для основной ветви);',
        '4) adaptiveBranches: 2–3 адаптивные ветви сценария (branchMode: "remedial" | "extension" | "time_compression" | "parallel" | "alternative", differentiationAxis: "difficulty" | "pace" | "role" | "alternative_activity" | "time_budget", triggerCondition: "struggling" | "fast_finishers" | "time_shortage" | "role_differentiation" | "alternative_path", targetStageId, baseActivityId — ссылка на ID активности, adaptationPlan, preservedOutcomeIds).',
      ]
        .filter(Boolean)
        .join('\n');

      const { data: validated, usage } = await generateJsonWithRetry({
        endpoint: '/api/ai/content',
        systemInstruction,
        prompt,
        thinkingMode: 'deep',
        schema: {
          type: Type.OBJECT,
          properties: {
            methods: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  name: { type: Type.STRING },
                  technologyId: { type: Type.STRING },
                  technologyName: { type: Type.STRING },
                  stageHint: { type: Type.STRING },
                  description: { type: Type.STRING },
                  selected: { type: Type.BOOLEAN },
                },
                required: ['id', 'name', 'technologyId', 'technologyName', 'stageHint', 'description', 'selected'],
              },
            },
            stages: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  title: { type: Type.STRING },
                  stageGoal: { type: Type.STRING },
                  durationMinutes: { type: Type.INTEGER },
                  methodUsed: { type: Type.STRING },
                  workForm: { type: Type.STRING },
                  teacherActivity: { type: Type.STRING },
                  studentActivity: { type: Type.STRING },
                  uudFormed: { type: Type.STRING },
                  expectedOutcome: { type: Type.STRING },
                  linkedOutcomeIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: [
                  'id',
                  'title',
                  'stageGoal',
                  'durationMinutes',
                  'methodUsed',
                  'workForm',
                  'teacherActivity',
                  'studentActivity',
                  'uudFormed',
                  'expectedOutcome',
                ],
              },
            },
            learningActivities: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  stageId: { type: Type.STRING },
                  order: { type: Type.INTEGER },
                  title: { type: Type.STRING },
                  kind: { type: Type.STRING },
                  minutes: { type: Type.INTEGER },
                  teacherAction: { type: Type.STRING },
                  studentCognitiveAction: { type: Type.STRING },
                  workForm: { type: Type.STRING },
                  outcomeIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                  evidenceIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                  criterionIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                  branchType: { type: Type.STRING },
                },
                required: [
                  'id',
                  'stageId',
                  'order',
                  'title',
                  'kind',
                  'minutes',
                  'teacherAction',
                  'studentCognitiveAction',
                  'workForm',
                  'outcomeIds',
                  'branchType',
                ],
              },
            },
            adaptiveBranches: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  branchMode: { type: Type.STRING },
                  differentiationAxis: { type: Type.STRING },
                  triggerCondition: { type: Type.STRING },
                  targetStageId: { type: Type.STRING },
                  baseActivityId: { type: Type.STRING },
                  adaptationPlan: { type: Type.STRING },
                  preservedOutcomeIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: [
                  'id',
                  'branchMode',
                  'differentiationAxis',
                  'triggerCondition',
                  'targetStageId',
                  'baseActivityId',
                  'adaptationPlan',
                  'preservedOutcomeIds',
                ],
              },
            },
          },
          required: ['methods', 'stages', 'learningActivities', 'adaptiveBranches'],
        },
        validate: (raw) =>
          validateContentPlanResponse(raw, duration, { preserveHonestDurations: true }),
      });

      recordSessionAiCost(req, usage.estimatedCostUsd);
      res.json({ ...validated, _usage: usage });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 3b. Surgical Single-Stage AI Improvement
  app.post('/api/ai/improve-stage', async (req, res) => {
    try {
      const {
        subject,
        agent,
        primaryTechnologyId,
        primaryTechnologyName,
        technologies,
        supportingTechnologyIds,
        parameters,
        concept,
        goals,
        subjectContent,
        stage,
        instruction,
      } = req.body;
      if (!stage || !instruction) {
        return res.status(400).json({ error: 'Передайте этап урока и запрос на улучшение.' });
      }
      const techMechanism = getTechnologyMechanismGuide(primaryTechnologyName);
      const systemInstruction = [
        buildPersonaSystemInstruction({
          subject,
          agent,
          primaryTechnologyId,
          primaryTechnologyName,
          technologies,
          supportingTechnologyIds,
          parameters,
          concept,
        }),
        getExpertModeById('tech_expert').systemRubric,
        techMechanism,
        getExpertModeById('organization_expert').systemRubric,
      ]
        .filter(Boolean)
        .join('\n\n');

      const { data, usage } = await generateJsonWithRetry<{
        stageGoal: string;
        methodUsed: string;
        workForm: string;
        teacherActivity: string;
        studentActivity: string;
        uudFormed: string;
        expectedOutcome: string;
      }>({
        endpoint: '/api/ai/improve-stage',
        systemInstruction,
        prompt: [
          `Точечно улучши ОДИН этап технологической карты урока, сохраняя его название и длительность (${stage.durationMinutes} мин).`,
          goals?.mainGoal ? `Главная цель урока: ${goals.mainGoal}` : '',
          goals?.subjectResults?.length
            ? `Предметные результаты: ${goals.subjectResults.join('; ')}`
            : '',
          `Этап: «${stage.title}»`,
          stage.stageGoal ? `Текущая цель этапа: ${stage.stageGoal}` : '',
          `Текущий метод: ${stage.methodUsed || '—'}`,
          `Текущая форма работы: ${stage.workForm || '—'}`,
          `Текущая деятельность учителя: ${stage.teacherActivity || '—'}`,
          `Текущая деятельность учеников: ${stage.studentActivity || '—'}`,
          subjectContent?.keyConcepts?.length
            ? `Ключевые термины урока: ${subjectContent.keyConcepts.join(', ')}`
            : '',
          `ЗАПРОС УЧИТЕЛЯ НА УЛУЧШЕНИЕ: ${instruction}`,
          'Сделай формулировки конкретными, живыми, методически сильными и реализуемыми ровно за отведённые минуты.',
        ]
          .filter(Boolean)
          .join('\n'),
        schema: {
          type: Type.OBJECT,
          properties: {
            stageGoal: { type: Type.STRING },
            methodUsed: { type: Type.STRING },
            workForm: { type: Type.STRING },
            teacherActivity: { type: Type.STRING },
            studentActivity: { type: Type.STRING },
            uudFormed: { type: Type.STRING },
            expectedOutcome: { type: Type.STRING },
          },
          required: [
            'stageGoal',
            'methodUsed',
            'workForm',
            'teacherActivity',
            'studentActivity',
            'uudFormed',
            'expectedOutcome',
          ],
        },
      });

      recordSessionAiCost(req, usage.estimatedCostUsd);
      res.json({
        ...stage,
        ...data,
        id: stage.id,
        title: stage.title,
        durationMinutes: stage.durationMinutes,
        _usage: usage,
      });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 4b. Generate Advanced Didactic Material / TRIZ & Analytical Tool (Canonical Frayer, Open Fishbone, TRIZ)
  app.post('/api/ai/advanced-material', async (req, res) => {
    try {
      const {
        subject,
        agent,
        primaryTechnologyId,
        primaryTechnologyName,
        technologies,
        supportingTechnologyIds,
        parameters,
        concept,
        goals,
        subjectContent,
        stages,
        materialType,
        materialLabel,
        approvedDecisions,
      } = req.body;
      if (!materialType) {
        return res.status(400).json({ error: 'Укажите тип дидактического инструмента.' });
      }
      const systemInstruction =
        buildPersonaSystemInstruction({
          subject,
          agent,
          primaryTechnologyId,
          primaryTechnologyName,
          technologies,
          supportingTechnologyIds,
          parameters,
          concept,
          approvedDecisions,
          includeDesignSkillIds: ['source_authenticity_3axis', 'honest_timing_and_ergonomics'],
        }) +
        '\n\n' +
        getExpertModeById('didactics_expert').systemRubric;

      const stageScenarioLines =
        Array.isArray(stages) && stages.length > 0
          ? stages
              .map(
                (s: { id: string; title: string; durationMinutes?: number; workForm?: string }, idx: number) =>
                  `  ${idx + 1}) [id: "${s.id}"] ${s.title} (${s.durationMinutes ?? '?'} мин | форма: ${s.workForm || '—'})`
              )
              .join('\n')
          : '';

      const canonicalHints: Record<string, string> = {
        frayer_model:
          'ОБЯЗАТЕЛЬНО заполни frayerQuadrants по канону 2×2: term (ключевое понятие), definition (строгое определение), characteristics (3–4 существенных признака), examples (2–3 примера), nonExamples (2–3 НЕ-примера — то, что ученики путают с понятием!).',
        fishbone:
          'ОБЯЗАТЕЛЬНО заполни fishboneData по канону: problem (голова — открытый вопрос), causes (3–4 верхние кости — причины), facts (3–4 нижние кости — подтверждающие факты), openStudentPrompt (ОТКРЫТЫЙ вопрос для хвоста ученику — без готового ответа!), teacherModelConclusion (ориентир вывода ТОЛЬКО для учителя).',
        triz_system_operator:
          'ОБЯЗАТЕЛЬНО заполни trizData: contradiction (реальное противоречие), ikr (Идеальный конечный результат), resources (доступные ресурсы системы), resolutionPrinciple (приём разрешения противоречия).',
        triz_contradiction:
          'ОБЯЗАТЕЛЬНО заполни trizData: contradiction, ikr, resources, resolutionPrinciple.',
      };

      const { data: validated, usage } = await generateJsonWithRetry({
        endpoint: '/api/ai/advanced-material',
        systemInstruction,
        prompt: [
          `Создай готовый к использованию на уроке продвинутый дидактический инструмент: «${materialLabel || materialType}» (тип: ${materialType}).`,
          `Цель урока: ${goals?.mainGoal || ''}`,
          subjectContent?.keyConcepts?.length
            ? `Ключевые понятия: ${subjectContent.keyConcepts.join(', ')}`
            : '',
          stageScenarioLines
            ? `ЭТАПЫ УРОКА (выбери точный targetStageId, если инструмент встроен в урок, и оцени реалистичное время estimatedMinutes):\n${stageScenarioLines}`
            : '',
          canonicalHints[materialType] ||
            'Сделай материал максимально предметным и готовым к раздаче ученикам. Все ключи/ответы вынеси строго в teacherAnswerKey и teacherGuide (НЕ в текст задания для ученика!).',
          'Укажи integrationMode: "in_lesson" (если реально укладывается в хронометраж 45 мин) или "optional_extra" (если лучше вынести в банк дополнительных материалов).',
        ]
          .filter(Boolean)
          .join('\n'),
        schema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            summary: { type: Type.STRING },
            integrationMode: { type: Type.STRING },
            targetStageId: { type: Type.STRING },
            targetStageTitle: { type: Type.STRING },
            estimatedMinutes: { type: Type.INTEGER },
            studentPromptOnly: { type: Type.STRING },
            teacherAnswerKey: { type: Type.STRING },
            sections: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  heading: { type: Type.STRING },
                  items: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: ['heading', 'items'],
              },
            },
            teacherGuide: { type: Type.STRING },
            ...(materialType === 'frayer_model'
              ? {
                  frayerQuadrants: {
                    type: Type.OBJECT,
                    properties: {
                      term: { type: Type.STRING },
                      definition: { type: Type.STRING },
                      characteristics: { type: Type.ARRAY, items: { type: Type.STRING } },
                      examples: { type: Type.ARRAY, items: { type: Type.STRING } },
                      nonExamples: { type: Type.ARRAY, items: { type: Type.STRING } },
                    },
                    required: ['term', 'definition', 'characteristics', 'examples', 'nonExamples'],
                  },
                }
              : {}),
            ...(materialType === 'fishbone'
              ? {
                  fishboneData: {
                    type: Type.OBJECT,
                    properties: {
                      problem: { type: Type.STRING },
                      causes: { type: Type.ARRAY, items: { type: Type.STRING } },
                      facts: { type: Type.ARRAY, items: { type: Type.STRING } },
                      openStudentPrompt: { type: Type.STRING },
                      teacherModelConclusion: { type: Type.STRING },
                    },
                    required: ['problem', 'causes', 'facts', 'openStudentPrompt', 'teacherModelConclusion'],
                  },
                }
              : {}),
            ...(materialType === 'triz_system_operator' || materialType === 'triz_contradiction'
              ? {
                  trizData: {
                    type: Type.OBJECT,
                    properties: {
                      contradiction: { type: Type.STRING },
                      ikr: { type: Type.STRING },
                      resources: { type: Type.ARRAY, items: { type: Type.STRING } },
                      resolutionPrinciple: { type: Type.STRING },
                    },
                    required: ['contradiction', 'ikr', 'resources', 'resolutionPrinciple'],
                  },
                }
              : {}),
          },
          required: ['title', 'summary', 'integrationMode', 'estimatedMinutes', 'sections', 'teacherGuide'],
        },
        validate: (raw) => validateAdvancedMaterialResponse(raw, materialType),
      });

      recordSessionAiCost(req, usage.estimatedCostUsd);
      res.json({ ...validated, _usage: usage });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 4. Generate Didactic Materials, Grading Criteria (with levelZero & assessedProduct) & 3-axis Source Attribution
  app.post('/api/ai/materials', async (req, res) => {
    try {
      const {
        subject,
        agent,
        primaryTechnologyId,
        primaryTechnologyName,
        technologyNames,
        supportingTechnologyIds,
        parameters,
        concept,
        goals,
        contentScope,
        backwardDesign,
        learningOutcomes,
        learningActivities,
        subjectContent,
        stages,
        approvedDecisions,
      } = req.body;
      const systemInstruction =
        buildPersonaSystemInstruction({
          subject,
          agent,
          primaryTechnologyId,
          primaryTechnologyName,
          technologies: technologyNames,
          supportingTechnologyIds,
          parameters,
          concept,
          contentScope,
          approvedDecisions,
          includeDesignSkillIds: ['source_authenticity_3axis', 'ubd_backward_design_extended'],
        }) +
        '\n\n' +
        getExpertModeById('didactics_expert').systemRubric;

      const activitiesDigest =
        Array.isArray(learningActivities) && learningActivities.length > 0
          ? learningActivities
              .map(
                (a: { id: string; title: string; stageId: string; minutes: number }) =>
                  `  - [activityId: "${a.id}"] ${a.title} (${a.minutes} мин)`
              )
              .join('\n')
          : '';

      const fullStagesDigest =
        Array.isArray(stages) && stages.length > 0
          ? stages
              .map(
                (
                  s: {
                    title: string;
                    durationMinutes?: number;
                    methodUsed?: string;
                    workForm?: string;
                    studentActivity?: string;
                  },
                  idx: number
                ) =>
                  `  ${idx + 1}) ${s.title} (${s.durationMinutes ?? '?'} мин | приём: ${s.methodUsed || '—'} | форма: ${s.workForm || '—'})\n     Ученики: ${clampString(s.studentActivity, 500)}`
              )
              .join('\n')
          : 'Этапы пока не заполнены';

      const outcomesDigest =
        Array.isArray(learningOutcomes) && learningOutcomes.length > 0
          ? learningOutcomes.map((o: { id: string; text: string }) => `${o.id}: ${o.text}`).join('; ')
          : '';

      const prompt = [
        `Цель урока: ${goals?.mainGoal || ''}`,
        outcomesDigest ? `Результаты (ID): ${outcomesDigest}` : '',
        `Предметные результаты: ${(goals?.subjectResults ?? []).join('; ')}`,
        subjectContent?.keyConcepts?.length
          ? `Ключевые понятия: ${subjectContent.keyConcepts.join(', ')}`
          : '',
        activitiesDigest
          ? `УЧЕБНЫЕ АКТИВНОСТИ (привяжи каждое задание рабочего листа к точному activityId):\n${activitiesDigest}`
          : '',
        `ПОЛНЫЙ СЦЕНАРИЙ УРОКА:\n${fullStagesDigest}`,
        backwardDesign?.criteria?.length > 0
          ? `УЖЕ СПРОЕКТИРОВАННЫЕ КРИТЕРИИ ОБРАТНОГО ДИЗАЙНА (сохрани и уточни при необходимости): ${backwardDesign.criteria
              .map((c: { id: string; criterion: string }) => `${c.id}: ${c.criterion}`)
              .join('; ')}`
          : '',
        '',
        'Разработай готовый комплект дидактических материалов (СТРОГО соблюдай политику подлинности источников по 3 осям!):',
        '1) worksheetTasks: 3 задания (Базовый, Повышенный' +
          (parameters?.inclusiveClass ? ', Инклюзивная адаптация' : ', практико-ориентированный Повышенный/Базовый') +
          '). Для каждого задания заполни: activityId (из списка активностей), sourceMaterial, instruction, studentResponseFormat, answerHint (СТРОГО для учителя — не дублируй в instruction!), linkedOutcomeIds и sourceRecord с 3 осями:',
        '   - materialType: "authentic_document" | "adapted_document" | "scholarly_interpretation" | "literary_reconstruction"',
        '   - verificationStatus: "supported" | "partially_supported" | "unverified" (НИКОГДА не выдумывай подлинную цитату — если это учебная реконструкция или адаптация, честно укажи materialType = "literary_reconstruction" или "adapted_document" и allowedUsage = "motivation" или "context")',
        '   - allowedUsage: "factual_evidence" | "context" | "motivation" | "role_simulation"',
        '   - attribution (автор, документ, год/издание), excerpt (фрагмент).',
        '2) groupActivityTitle, groupActivityDescription (согласуй с форматом организации класса);',
        '3) glossary (ключевые понятия);',
        '4) miniQuiz (3 вопроса с 4 вариантами и верным ответом);',
        '5) homeworkBasic и homeworkCreative;',
        '6) criteria (3–4 критерия по 3 балла, КАЖДЫЙ с assessedProduct, levelHigh, levelMedium, levelLow и ОБЯЗАТЕЛЬНЫМ levelZero — описание 0 баллов);',
        '7) reflection (techniqueName, format, prompts, teacherNote).',
      ]
        .filter(Boolean)
        .join('\n');

      const { data, usage } = await generateJsonWithRetry({
        endpoint: '/api/ai/materials',
        systemInstruction,
        prompt,
        thinkingMode: 'deep',
        schema: {
          type: Type.OBJECT,
          properties: {
            worksheetTasks: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  level: { type: Type.STRING },
                  title: { type: Type.STRING },
                  activityId: { type: Type.STRING },
                  linkedOutcomeIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                  cognitiveAction: { type: Type.STRING },
                  sourceMaterial: { type: Type.STRING },
                  sourceRecord: {
                    type: Type.OBJECT,
                    properties: {
                      id: { type: Type.STRING },
                      title: { type: Type.STRING },
                      materialType: { type: Type.STRING },
                      verificationStatus: { type: Type.STRING },
                      allowedUsage: { type: Type.STRING },
                      attribution: { type: Type.STRING },
                      excerpt: { type: Type.STRING },
                    },
                    required: [
                      'id',
                      'title',
                      'materialType',
                      'verificationStatus',
                      'allowedUsage',
                      'attribution',
                      'excerpt',
                    ],
                  },
                  instruction: { type: Type.STRING },
                  studentResponseFormat: { type: Type.STRING },
                  answerHint: { type: Type.STRING },
                },
                required: [
                  'id',
                  'level',
                  'title',
                  'sourceMaterial',
                  'sourceRecord',
                  'instruction',
                  'studentResponseFormat',
                  'answerHint',
                ],
              },
            },
            groupActivityTitle: { type: Type.STRING },
            groupActivityDescription: { type: Type.STRING },
            glossary: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  term: { type: Type.STRING },
                  definition: { type: Type.STRING },
                },
                required: ['term', 'definition'],
              },
            },
            miniQuiz: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  question: { type: Type.STRING },
                  options: { type: Type.ARRAY, items: { type: Type.STRING } },
                  correctAnswer: { type: Type.STRING },
                },
                required: ['id', 'question', 'options', 'correctAnswer'],
              },
            },
            homeworkBasic: { type: Type.STRING },
            homeworkCreative: { type: Type.STRING },
            criteria: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  criterion: { type: Type.STRING },
                  assessedProduct: { type: Type.STRING },
                  outcomeIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                  levelHigh: { type: Type.STRING },
                  levelMedium: { type: Type.STRING },
                  levelLow: { type: Type.STRING },
                  levelZero: { type: Type.STRING },
                  maxPoints: { type: Type.INTEGER },
                },
                required: [
                  'id',
                  'criterion',
                  'assessedProduct',
                  'levelHigh',
                  'levelMedium',
                  'levelLow',
                  'levelZero',
                  'maxPoints',
                ],
              },
            },
            reflection: {
              type: Type.OBJECT,
              properties: {
                techniqueName: { type: Type.STRING },
                format: { type: Type.STRING },
                prompts: { type: Type.ARRAY, items: { type: Type.STRING } },
                teacherNote: { type: Type.STRING },
              },
              required: ['techniqueName', 'format', 'prompts', 'teacherNote'],
            },
          },
          required: [
            'worksheetTasks',
            'groupActivityTitle',
            'groupActivityDescription',
            'glossary',
            'miniQuiz',
            'homeworkBasic',
            'homeworkCreative',
            'criteria',
            'reflection',
          ],
        },
        validate: validateMaterialsResponse,
      });

      recordSessionAiCost(req, usage.estimatedCostUsd);
      res.json({ ...data, _usage: usage });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 5. Finalize FGOS Metadata & Methodological Summary
  app.post('/api/ai/fgos-summary', async (req, res) => {
    try {
      const {
        subject,
        agent,
        primaryTechnologyId,
        primaryTechnologyName,
        technologyNames,
        supportingTechnologyIds,
        parameters,
        goals,
        stages,
      } = req.body;
      const systemInstruction = buildPersonaSystemInstruction({
        subject,
        agent,
        primaryTechnologyId,
        primaryTechnologyName,
        technologies: technologyNames,
        supportingTechnologyIds,
        parameters,
      });

      const { data, usage } = await generateJsonWithRetry({
        endpoint: '/api/ai/fgos-summary',
        systemInstruction,
        prompt: [
          `Цель: ${goals?.mainGoal ?? ''}`,
          `Этапы: ${(stages ?? []).map((s: { title: string }) => s.title).join(', ')}`,
          'Подготовь финальные поля паспорта технологической карты по ФГОС: тип урока по ФГОС, список оборудования (3–4 пункта), цифровые образовательные ресурсы (2–3 пункта), межпредметные связи и краткое методическое заключение (2–3 предложения).',
        ].join('\n'),
        schema: {
          type: Type.OBJECT,
          properties: {
            lessonType: { type: Type.STRING },
            equipment: { type: Type.ARRAY, items: { type: Type.STRING } },
            digitalResources: { type: Type.ARRAY, items: { type: Type.STRING } },
            interdisciplinaryLinks: { type: Type.STRING },
            methodologicalSummary: { type: Type.STRING },
          },
          required: [
            'lessonType',
            'equipment',
            'digitalResources',
            'interdisciplinaryLinks',
            'methodologicalSummary',
          ],
        },
      });
      const validated = validateFgosExtrasResponse(data);
      recordSessionAiCost(req, usage.estimatedCostUsd);
      res.json({ ...validated, _usage: usage });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 5b. Generate Editable Professional Lesson Presentation Slides
  app.post('/api/ai/presentation', async (req, res) => {
    try {
      const { subject, agent, technologyNames, parameters, goals, stages, materials, theme } =
        req.body;
      if (!subject || !parameters?.topic) {
        return res
          .status(400)
          .json({ error: 'Сначала укажите предмет и тему урока для создания презентации.' });
      }
      const systemInstruction = buildPersonaSystemInstruction({
        subject,
        agent,
        technologies: technologyNames,
        parameters,
      });

      const prompt = [
        `Цель урока: ${goals?.mainGoal || ''}`,
        `Этапы урока: ${(stages ?? []).map((s: { title: string; durationMinutes: number; methodUsed: string }) => `${s.title} (${s.durationMinutes} мин, приём: ${s.methodUsed})`).join('; ')}`,
        `Глоссарий: ${(materials?.glossary ?? []).map((g: { term: string }) => g.term).join(', ')}`,
        `Групповая активность: ${materials?.groupActivityTitle || ''}`,
        `Рефлексия: ${materials?.reflection?.techniqueName || ''}`,
        'Создай профессиональную презентацию к уроку из 7–8 слайдов, готовую к показу в классе и экспорту в PowerPoint.',
        'Чередуй типы макетов (layout): строго одно из значений "title", "objectives", "content", "two_column", "activity_quiz".',
        'Пиши тезисы лаконично (3–4 пункта на слайд), а подробные пояснения, ключи ответов и реплики учителя помещай СТРОГО в speakerNotes.',
        'Если layout !== "two_column", передавай пустую строку в rightColumnTitle и пустой массив [] в rightColumnBullets.',
      ].join('\n');

      const { data, usage } = await generateJsonWithRetry<{ slides: unknown[] }>({
        endpoint: '/api/ai/presentation',
        systemInstruction,
        prompt,
        schema: {
          type: Type.OBJECT,
          properties: {
            slides: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  layout: { type: Type.STRING },
                  stageLabel: { type: Type.STRING },
                  title: { type: Type.STRING },
                  subtitle: { type: Type.STRING },
                  bullets: { type: Type.ARRAY, items: { type: Type.STRING } },
                  rightColumnTitle: { type: Type.STRING },
                  rightColumnBullets: { type: Type.ARRAY, items: { type: Type.STRING } },
                  callout: { type: Type.STRING },
                  speakerNotes: { type: Type.STRING },
                },
                required: [
                  'id',
                  'layout',
                  'stageLabel',
                  'title',
                  'subtitle',
                  'bullets',
                  'rightColumnTitle',
                  'rightColumnBullets',
                  'callout',
                  'speakerNotes',
                ],
              },
            },
          },
          required: ['slides'],
        },
      });

      const allowedLayouts = new Set([
        'title',
        'objectives',
        'content',
        'two_column',
        'activity_quiz',
      ]);
      const sanitizedSlides = (data.slides ?? []).map((raw: unknown, idx: number) => {
        const s = raw as Record<string, unknown>;
        const layout =
          typeof s.layout === 'string' && allowedLayouts.has(s.layout)
            ? s.layout
            : idx === 0
            ? 'title'
            : 'content';
        return {
          id: typeof s.id === 'string' && s.id ? s.id : `ai-slide-${Date.now()}-${idx + 1}`,
          layout,
          stageLabel: String(s.stageLabel ?? `Слайд ${idx + 1}`),
          title: String(s.title ?? ''),
          subtitle: String(s.subtitle ?? ''),
          bullets: Array.isArray(s.bullets) ? s.bullets.map(String) : [],
          rightColumnTitle: String(s.rightColumnTitle ?? ''),
          rightColumnBullets: Array.isArray(s.rightColumnBullets)
            ? s.rightColumnBullets.map(String)
            : [],
          callout: String(s.callout ?? ''),
          speakerNotes: String(s.speakerNotes ?? ''),
        };
      });

      recordSessionAiCost(req, usage.estimatedCostUsd);
      res.json({
        theme: theme || 'academic_amber',
        slides: sanitizedSlides,
        _usage: usage,
      });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 5c. Refine a Single Selected Slide Text Block
  app.post('/api/ai/refine-slide-block', async (req, res) => {
    try {
      const { subject, agent, parameters, slideTitle, blockLabel, currentText, mode } = req.body;
      if (!currentText || typeof currentText !== 'string' || !currentText.trim()) {
        return res.status(400).json({ error: 'Выберите непустой текстовый блок для улучшения.' });
      }
      const systemInstruction = buildPersonaSystemInstruction({
        subject,
        agent,
        parameters,
      });

      const modeInstructions: Record<string, string> = {
        shorter: 'Сократи этот фрагмент для слайда так, чтобы он легко читался с проектора.',
        clearer: 'Сделай формулировку более понятной, живой и методически точной.',
        vivid: 'Сделай формулировку более выразительной и вовлекающей, сохранив научную точность.',
      };

      const { data, usage } = await generateJsonWithRetry<{ text: string }>({
        endpoint: '/api/ai/refine-slide-block',
        systemInstruction,
        prompt: [
          `Слайд: «${slideTitle || 'Без заголовка'}».`,
          `Редактируемый блок: ${blockLabel || 'Текстовый блок'}.`,
          `Текущий текст блока: «${currentText}».`,
          modeInstructions[mode] ?? modeInstructions.clearer,
          'Верни ТОЛЬКО обновлённый текст этого одного блока в поле text.',
        ].join('\n'),
        schema: {
          type: Type.OBJECT,
          properties: {
            text: { type: Type.STRING },
          },
          required: ['text'],
        },
      });

      recordSessionAiCost(req, usage.estimatedCostUsd);
      res.json({ text: (data.text ?? currentText).trim(), _usage: usage });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 5d. Tier 2 Deep AI Methodological Expertise (14-direction rubric)
  app.post('/api/ai/audit', async (req, res) => {
    try {
      const { context, sourceHash } = req.body;
      if (!context || typeof context.stepDigest !== 'string' || !context.stepDigest.trim()) {
        return res.status(400).json({ error: 'Недостаточно данных карты урока для методической экспертизы.' });
      }

      const techMechanism = getTechnologyMechanismGuide(context?.primaryTechnologyName);
      const systemInstruction = [
        buildPersonaSystemInstruction(context),
        'Ты проводишь строгую, профессиональную критическую экспертизу технологической карты урока с позиции опытного российского методиста ФГОС/ФОП (Уровень 2 экспертизы).',
        'НЕ завышай оценки и НЕ льсти. Отличай реальную методическую проработку от имитации инноваций, общих клише и шаблонной генерации ИИ.',
        techMechanism,
      ]
        .filter(Boolean)
        .join('\n\n');

      const directionsBlock = AUDIT_14_DIRECTIONS.map(
        (d) =>
          `${d.number}) id: "${d.id}", expertMode: "${d.expertMode}", title: "${d.title}", defaultTargetStep: ${d.defaultTargetStep} — ${d.checkInstruction}`
      ).join('\n');

      const prompt = [
        'Проведи критическую методическую экспертизу технологической карты урока строго по всем 14 обязательным направлениям (dimensions):',
        directionsBlock,
        '',
        'Правила вывода:',
        '- Верни ровно 14 элементов в массиве dimensions с точными значениями id и expertMode.',
        '- Допустимые значения verdict и overallVerdict: "strong" | "needs_work" | "critical" | "insufficient_data".',
        '- Используй "insufficient_data", если в карте не заполнены исходные данные для честной проверки.',
        '- strengths: 2–4 реальных сильных стороны; criticalRisks: 2–4 главных риска.',
        '- targetStep: целое число от 1 до 6.',
        '',
        'ПОЛНЫЙ ДАЙДЖЕСТ КАРТЫ УРОКА:',
        clampString(context.stepDigest, MAX_AURA_CONTEXT_DIGEST_CHARS),
      ].join('\n');

      const { data: audit, usage } = await generateJsonWithRetry({
        endpoint: '/api/ai/audit',
        systemInstruction,
        prompt,
        thinkingMode: 'deep',
        schema: {
          type: Type.OBJECT,
          properties: {
            overallVerdict: { type: Type.STRING },
            executiveSummary: { type: Type.STRING },
            strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
            criticalRisks: { type: Type.ARRAY, items: { type: Type.STRING } },
            dimensions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  title: { type: Type.STRING },
                  expertMode: { type: Type.STRING },
                  verdict: { type: Type.STRING },
                  analysis: { type: Type.STRING },
                  concreteFix: { type: Type.STRING },
                  targetStep: { type: Type.INTEGER },
                },
                required: [
                  'id',
                  'title',
                  'expertMode',
                  'verdict',
                  'analysis',
                  'concreteFix',
                  'targetStep',
                ],
              },
            },
          },
          required: ['overallVerdict', 'executiveSummary', 'strengths', 'criticalRisks', 'dimensions'],
        },
        validate: (raw) => validateAiAuditResponse(raw, String(sourceHash || '')),
      });

      recordSessionAiCost(req, usage.estimatedCostUsd);
      res.json({ audit, _usage: usage });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 5e. Stage-by-Stage Methodological Expertise & Teacher Approval Endpoint
  app.post('/api/ai/stage-review', async (req, res) => {
    try {
      const { target, context, sourceHash } = req.body as {
        target?: ExpertReviewTarget;
        context?: { stepDigest?: string; primaryTechnologyName?: string } & Record<string, unknown>;
        sourceHash?: string;
      };
      if (!target || !(target in EXPERT_REVIEW_TARGETS)) {
        return res.status(400).json({ error: 'Укажите корректный блок урока для поэтапной экспертизы.' });
      }
      if (!context || typeof context.stepDigest !== 'string' || !context.stepDigest.trim()) {
        return res.status(400).json({ error: 'Недостаточно данных урока для проведения экспертизы блока.' });
      }

      const spec = getExpertReviewTargetSpec(target);
      const expertModeSpec = getExpertModeById(spec.expertMode);
      const techMechanism =
        target === 'technologies' || target === 'lessonPlan'
          ? getTechnologyMechanismGuide(context.primaryTechnologyName)
          : '';

      const systemInstruction = [
        buildPersonaSystemInstruction(context),
        expertModeSpec.systemRubric,
        techMechanism,
        'Ты проводишь КОМПАКТНУЮ, ПРОФЕССИОНАЛЬНУЮ поэтапную методическую экспертизу конкретного блока урока, уважая право педагога на авторскую формулировку.',
      ]
        .filter(Boolean)
        .join('\n\n');

      const proposalHint =
        spec.allowedProposalFields.length > 0
          ? `Допустимые поля для recommendedProposal: ${spec.allowedProposalFields
              .map((f) => `"${f.fieldKey}" (${f.label})`)
              .join(', ')}. Если правка одного поля не требуется — передай пустые строки.`
          : 'Для этого блока передай пустые строки в recommendedProposal.';

      const prompt = [
        `БЛОК ЭКСПЕРТИЗЫ: ${spec.title} (target: "${target}", эксперт: ${expertModeSpec.code} · ${expertModeSpec.title}).`,
        spec.reviewInstruction,
        '',
        'Правила вывода:',
        '- verdict: "approved" | "recommendations" | "contradictions" | "insufficient_data".',
        '- summary: 1–2 ёмких предложения.',
        '- findings: 3–5 конкретных критериев разбора (id, criterion, status, comment, suggestion).',
        `- ${proposalHint}`,
        '',
        'ПОЛНЫЙ АКТУАЛЬНЫЙ КОНТЕКСТ УРОКА:',
        clampString(context.stepDigest, MAX_AURA_CONTEXT_DIGEST_CHARS),
      ].join('\n');

      const { data: review, usage } = await generateJsonWithRetry({
        endpoint: '/api/ai/stage-review',
        systemInstruction,
        prompt,
        thinkingMode: 'deep',
        schema: {
          type: Type.OBJECT,
          properties: {
            verdict: { type: Type.STRING },
            summary: { type: Type.STRING },
            findings: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  criterion: { type: Type.STRING },
                  status: { type: Type.STRING },
                  comment: { type: Type.STRING },
                  suggestion: { type: Type.STRING },
                },
                required: ['id', 'criterion', 'status', 'comment', 'suggestion'],
              },
            },
            recommendedProposal: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                fieldKey: { type: Type.STRING },
                value: { type: Type.STRING },
              },
              required: ['label', 'fieldKey', 'value'],
            },
          },
          required: ['verdict', 'summary', 'findings', 'recommendedProposal'],
        },
        validate: (raw) => validateStageReviewResponse(raw, target, String(sourceHash || '')),
      });

      recordSessionAiCost(req, usage.estimatedCostUsd);
      res.json({ review, _usage: usage });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 6. Upgraded 7-Phase CoDesignProtocol Aura Chat (returns reply + nextPhase + alternatives + diff patchProposal)
  app.post('/api/ai/chat', async (req, res) => {
    try {
      const {
        message,
        history,
        context,
        expertMode,
        coDesignPhase,
        collaborationMode,
        challengeLevel,
        lockedFields,
        lessonId,
        revisionId,
      } = req.body;
      if (!message || typeof message !== 'string' || !message.trim()) {
        return res.status(400).json({ error: 'Введите сообщение для AI-ассистента.' });
      }

      const stepNum = (Number(context?.currentStep) || 1) as StepId;
      const activeModeSpec = getExpertModeById(
        typeof expertMode === 'string' && expertMode
          ? expertMode
          : getDefaultExpertModeForStep(stepNum)
      );
      const techMechanism =
        activeModeSpec.id === 'tech_expert'
          ? getTechnologyMechanismGuide(context?.primaryTechnologyName)
          : '';
      const stepDigest = clampString(context?.stepDigest, MAX_AURA_CONTEXT_DIGEST_CHARS);

      const currentPhase = (coDesignPhase || 'diagnose') as CoDesignPhase;
      const activeCollabMode = (collaborationMode ||
        context?.agent?.collaborationMode ||
        'co_design') as CollaborationModeId;
      const activeChallenge = (challengeLevel ||
        context?.agent?.challengeLevel ||
        'mentor') as MentorshipChallengeLevel;
      const safeLockedFields: string[] = Array.isArray(lockedFields)
        ? lockedFields.filter((f: unknown): f is string => typeof f === 'string')
        : [];

      const protocolInstruction = buildCoDesignProtocolInstruction({
        currentPhase,
        collaborationMode: activeCollabMode,
        challengeLevel: activeChallenge,
        lockedFields: safeLockedFields,
      });

      const systemInstruction = [
        buildPersonaSystemInstruction({
          ...(context ?? {}),
          coDesignPhase: currentPhase,
        }),
        activeModeSpec.systemRubric,
        techMechanism,
        protocolInstruction,
        `Текущий этап конструктора: шаг ${stepNum} из 6. Активный экспертный режим Ауры: ${activeModeSpec.code} · ${activeModeSpec.title}.`,
        stepDigest
          ? `\nАКТУАЛЬНОЕ СОСТОЯНИЕ УРОКА УЧИТЕЛЯ (опирайся на точные ID и формулировки, не проси повторить то, что уже введено):\n${stepDigest}`
          : '',
      ]
        .filter(Boolean)
        .join('\n');

      // Preserve up to 30 history turns
      const recentHistory = Array.isArray(history) ? history.slice(-30) : [];
      const conversationText = recentHistory
        .map((m: { role: string; content: string }) =>
          `${m.role === 'user' ? 'Учитель' : 'Аура'}: ${clampString(m.content, 1000)}`
        )
        .join('\n');

      const prompt = conversationText
        ? `История диалога:\n${conversationText}\n\nНовое сообщение учителя: ${clampString(message, 2500)}`
        : clampString(message, 2500);

      const { data: structured, usage } = await generateJsonWithRetry({
        endpoint: '/api/ai/chat',
        systemInstruction,
        prompt,
        schema: CO_DESIGN_CHAT_RESPONSE_SCHEMA,
        validate: (raw) =>
          validateCoDesignChatResponse(raw, {
            lessonId: typeof lessonId === 'string' && lessonId ? lessonId : 'current',
            revisionId: Number(revisionId) || 1,
            fallbackPhase: currentPhase,
            lockedFields: safeLockedFields,
          }),
      });

      recordSessionAiCost(req, usage.estimatedCostUsd);
      res.json({ ...structured, _usage: usage });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Техкарта AI server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
