import { Type } from '@google/genai';
import type {
  CoDesignAlternative,
  CoDesignPhase,
  CollaborationModeId,
  LessonPatchChange,
  LessonPatchProposal,
  MentorshipChallengeLevel,
} from '../../src/types/lesson';

export const CO_DESIGN_PHASES: {
  id: CoDesignPhase;
  label: string;
  shortLabel: string;
  goal: string;
}[] = [
  {
    id: 'diagnose',
    label: '1. Диагностика замысла',
    shortLabel: 'Диагностика',
    goal: 'Понять педагогическую задачу, класс, реальные ограничения и авторский замысел учителя.',
  },
  {
    id: 'contradictions',
    label: '2. Выявление противоречий',
    shortLabel: 'Противоречия',
    goal: 'Показать скрытые риски: предрешённость цели, перегрузку 45 минут, разрыв критериев и заданий.',
  },
  {
    id: 'alternatives',
    label: '3. Предложение альтернатив',
    shortLabel: 'Альтернативы',
    goal: 'Предложить 2–3 методически различающиеся развилки без навязывания единственного шаблона.',
  },
  {
    id: 'rationale',
    label: '4. Методическое обоснование',
    shortLabel: 'Обоснование',
    goal: 'Объяснить плюсы, риски и влияние выбранного варианта на интеллектуальное действие ученика.',
  },
  {
    id: 'align',
    label: '5. Согласование решения',
    shortLabel: 'Согласование',
    goal: 'Зафиксировать осознанный выбор учителя и уважать его авторскую свободу.',
  },
  {
    id: 'apply',
    label: '6. Реализация (Diff-патч)',
    shortLabel: 'Применение',
    goal: 'Подготовить точечный проверяемый патч (Было → Стало), строго уважая заблокированные поля.',
  },
  {
    id: 'reflect',
    label: '7. Рефлексия и развитие',
    shortLabel: 'Рефлексия',
    goal: 'Осмыслить качество урока, риски поведения класса и вынести выводы на будущее.',
  },
];

const ALLOWED_PHASES = new Set<CoDesignPhase>(CO_DESIGN_PHASES.map((p) => p.id));

const SAFE_PATCHABLE_FIELD_PATHS = new Set([
  'parameters.superObjective',
  'parameters.topic',
  'concept.lessonMetaphor',
  'concept.mainConflict',
  'concept.problemQuestion',
  'concept.bigIdea',
  'goals.mainGoal',
  'goals.educationalTask',
  'goals.developmentalTask',
  'goals.upbringingTask',
  'materials.groupActivityTitle',
  'materials.groupActivityDescription',
  'materials.homeworkBasic',
  'materials.homeworkCreative',
  'fgosExtras.methodologicalSummary',
]);

export function buildCoDesignProtocolInstruction(params: {
  currentPhase: CoDesignPhase;
  collaborationMode: CollaborationModeId;
  challengeLevel: MentorshipChallengeLevel;
  lockedFields: string[];
}): string {
  const modeDesc: Record<CollaborationModeId, string> = {
    fast: 'БЫСТРОЕ ПРОЕКТИРОВАНИЕ: давай ёмкие, сразу применимые формулировки и готовый diff-патч при первом же запросе.',
    co_design:
      'СОВМЕСТНОЕ ПРОЕКТИРОВАНИЕ: веди диалог по 7 фазам CoDesignProtocol — сначала диагностируй и покажи риски/альтернативы, затем по согласованию предлагай проверяемый diff-патч.',
    expert_review:
      'ЭКСПЕРТИЗА АВТОРСКОЙ РАЗРАБОТКИ: выступай как требовательный и тактичный рецензент — проверяй замысел учителя, задавай точные методические вопросы и не переписывай авторский текст без явного согласия.',
  };

  const challengeDesc: Record<MentorshipChallengeLevel, string> = {
    assistant: 'Уровень вызова «Помощник»: бережно поддерживай, снимай рутину, формулируй чёткие заготовки.',
    mentor: 'Уровень вызова «Наставник»: объясняй методическую логику, мягко указывай на противоречия и предлагай 2–3 сильные альтернативы.',
    critical_partner:
      'Уровень вызова «Критический партнёр»: честно вскрывай имитацию технологий, предрешённость цели, перегрузку 45 минут и слабую доказательность источников.',
    co_researcher:
      'Уровень вызова «Соисследователь»: обсуждай нестандартные дидактические ходы, авторские отступления и глубину ученического исследования на равных.',
  };

  const phaseMeta =
    CO_DESIGN_PHASES.find((p) => p.id === params.currentPhase) ?? CO_DESIGN_PHASES[0];

  return [
    '=== ПРОТОКОЛ СОВМЕСТНОГО ПРОЕКТИРОВАНИЯ (CoDesignProtocol · 7 фаз) ===',
    `Режим работы: ${modeDesc[params.collaborationMode] ?? modeDesc.co_design}`,
    `Позиция Ауры: ${challengeDesc[params.challengeLevel] ?? challengeDesc.mentor}`,
    `Текущая фаза протокола: ${phaseMeta.label} (${phaseMeta.goal}).`,
    'Принцип авторской свободы: НИКОГДА не навязывай единственный шаблон и не отменяй осознанный выбор учителя. Всегда объясняй методическое обоснование.',
    params.lockedFields.length > 0
      ? `ЗАБЛОКИРОВАННЫЕ АВТОРСКИЕ ПОЛЯ (НИКОГДА не включай их в patchProposal): ${params.lockedFields.join(', ')}.`
      : '',
    'Допустимые поля для точечного diff-патча (patchProposal.changes[].fieldPath): ' +
      Array.from(SAFE_PATCHABLE_FIELD_PATHS).join(', ') +
      '.',
    'Если учитель просит улучшить конкретное поле или согласовал альтернативу — заполни patchProposal (иначе верни patchProposal.hasPatch = false и пустой массив changes).',
    'Если уместно показать методическую развилку — верни 2–3 краткие карточки в alternatives (иначе пустой массив).',
  ]
    .filter(Boolean)
    .join('\n');
}

export const CO_DESIGN_CHAT_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    reply: { type: Type.STRING },
    nextPhase: { type: Type.STRING },
    alternatives: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          title: { type: Type.STRING },
          questionOrFocus: { type: Type.STRING },
          rationale: { type: Type.STRING },
        },
        required: ['id', 'title', 'questionOrFocus', 'rationale'],
      },
    },
    patchProposal: {
      type: Type.OBJECT,
      properties: {
        hasPatch: { type: Type.BOOLEAN },
        summary: { type: Type.STRING },
        rationale: { type: Type.STRING },
        changes: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              fieldPath: { type: Type.STRING },
              label: { type: Type.STRING },
              before: { type: Type.STRING },
              after: { type: Type.STRING },
            },
            required: ['fieldPath', 'label', 'before', 'after'],
          },
        },
      },
      required: ['hasPatch', 'summary', 'rationale', 'changes'],
    },
  },
  required: ['reply', 'nextPhase', 'alternatives', 'patchProposal'],
};

export function validateCoDesignChatResponse(
  raw: unknown,
  meta: {
    lessonId: string;
    revisionId: number;
    fallbackPhase: CoDesignPhase;
    lockedFields: string[];
  }
): {
  reply: string;
  nextPhase: CoDesignPhase;
  alternatives: CoDesignAlternative[];
  patchProposal: LessonPatchProposal | null;
} {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Некорректный формат ответа CoDesignProtocol от Ауры.');
  }
  const obj = raw as Record<string, unknown>;
  const reply = typeof obj.reply === 'string' ? obj.reply.trim() : '';
  if (!reply) {
    throw new Error('Аура вернула пустой ответ.');
  }

  const rawPhase = typeof obj.nextPhase === 'string' ? obj.nextPhase.trim() : '';
  const nextPhase: CoDesignPhase = ALLOWED_PHASES.has(rawPhase as CoDesignPhase)
    ? (rawPhase as CoDesignPhase)
    : meta.fallbackPhase;

  const alternatives: CoDesignAlternative[] = (
    Array.isArray(obj.alternatives) ? obj.alternatives : []
  )
    .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object'))
    .map((a, idx) => ({
      id: typeof a.id === 'string' && a.id.trim() ? a.id.trim() : `alt-${idx + 1}`,
      title: typeof a.title === 'string' ? a.title.trim() : '',
      questionOrFocus: typeof a.questionOrFocus === 'string' ? a.questionOrFocus.trim() : '',
      rationale: typeof a.rationale === 'string' ? a.rationale.trim() : '',
    }))
    .filter((a) => a.title.length > 0 && a.questionOrFocus.length > 0)
    .slice(0, 3);

  const lockedSet = new Set(meta.lockedFields);
  let patchProposal: LessonPatchProposal | null = null;
  const rawPatch =
    obj.patchProposal && typeof obj.patchProposal === 'object'
      ? (obj.patchProposal as Record<string, unknown>)
      : null;

  if (rawPatch && rawPatch.hasPatch === true && Array.isArray(rawPatch.changes)) {
    const validChanges: LessonPatchChange[] = rawPatch.changes
      .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
      .map((c) => ({
        fieldPath: typeof c.fieldPath === 'string' ? c.fieldPath.trim() : '',
        label: typeof c.label === 'string' ? c.label.trim() : '',
        before: typeof c.before === 'string' ? c.before : '',
        after: typeof c.after === 'string' ? c.after.trim() : '',
      }))
      .filter(
        (c) =>
          SAFE_PATCHABLE_FIELD_PATHS.has(c.fieldPath) &&
          !lockedSet.has(c.fieldPath) &&
          c.after.length > 0
      );

    if (validChanges.length > 0) {
      patchProposal = {
        id: `patch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        targetLessonId: meta.lessonId,
        baseRevisionId: meta.revisionId,
        summary:
          typeof rawPatch.summary === 'string' && rawPatch.summary.trim()
            ? rawPatch.summary.trim()
            : 'Предложение точечного улучшения карты',
        rationale:
          typeof rawPatch.rationale === 'string' ? rawPatch.rationale.trim() : '',
        changes: validChanges,
        createdAt: new Date().toISOString(),
      };
    }
  }

  return {
    reply,
    nextPhase,
    alternatives,
    patchProposal,
  };
}
