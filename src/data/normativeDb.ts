import type { FgosLevel, NormativeAlignment } from '../types/lesson';

export interface NormativeDbEntry {
  id: string;
  subject: string;
  fgosLevel: FgosLevel;
  standardName: string;
  documentVersion: string;
  schoolYear: string;
  fopGrade: string;
  frpSection: string;
  keywords: string[];
  fipiCodes: string[];
  vprTasks: string[];
  officialUrl: string;
  notes: string;
}

export const NORMATIVE_DB_VERSION = '2025/2026-v1';

/**
 * Versioned local baseline of official Russian federal educational standards
 * (ФГОС, ФОП ООО/СОО, ФРП 2025, кодификаторы ФИПИ ОГЭ/ЕГЭ 2026, ВПР 2026).
 * Web Search Grounding supplements missing/elective topics without overriding verified entries.
 */
export const NORMATIVE_DATABASE: NormativeDbEntry[] = [
  {
    id: 'hist-1813-1814-fop8',
    subject: 'История',
    fgosLevel: 'ООО (5-9)',
    standardName: 'ФГОС ООО (Приказ Минпросвещения РФ № 287) · ФОП ООО · ФРП по истории',
    documentVersion: 'ФРП История 5–9 классы (ред. 2025 г., стр. 29) · ФОП ООО §150.6.2',
    schoolYear: '2025/2026',
    fopGrade: '8',
    frpSection: 'История России (8 класс): Внешняя политика Александра I. Заграничные походы русской армии 1813–1814 гг. Венский конгресс и Священный союз.',
    keywords: ['заграничные походы', '1813', '1814', 'лейпциг', 'венский конгресс', 'священный союз', 'париж 1814', 'александр i'],
    fipiCodes: ['ОГЭ История: 2.3 (Внешняя политика России в первой четверти XIX в.)', 'ЕГЭ История: 2.5 (Отечественная война 1812 г. и Заграничные походы)'],
    vprTasks: ['ВПР История 8 кл.: задания 3, 5, 7 (хронология, карта, причинно-следственные связи)'],
    officialUrl: 'https://edsoo.ru/rabochie-programmy/',
    notes: 'В ФРП 2025 г. тема отнесена к 8 классу (стр. 29); в ряде школ по переходным программам, на повторении или при подготовке к ОГЭ изучается в 9 классе.',
  },
  {
    id: 'hist-peter1-fop8',
    subject: 'История',
    fgosLevel: 'ООО (5-9)',
    standardName: 'ФГОС ООО · ФОП ООО · ФРП по истории',
    documentVersion: 'ФРП История 5–9 классы (ред. 2025 г.)',
    schoolYear: '2025/2026',
    fopGrade: '8',
    frpSection: 'История России (8 класс): Россия в эпоху преобразований Петра I. Реформы управления, экономики, культуры и быта.',
    keywords: ['пётр i', 'петр i', 'петровск', 'табель о рангах', 'коллегии', 'подушная подать', 'северная война'],
    fipiCodes: ['ОГЭ История: 2.1 (Эпоха петровских преобразований)', 'ЕГЭ История: 2.1 (Россия в конце XVII — первой четверти XVIII в.)'],
    vprTasks: ['ВПР История 8 кл.: задания 2, 4, 6 (термины, исторический источник, оценка реформ)'],
    officialUrl: 'https://edsoo.ru/rabochie-programmy/',
    notes: 'Соответствует модулю «Россия в конце XVII — XVIII в.» (8 класс ФОП ООО).',
  },
  {
    id: 'hist-1812-fop8',
    subject: 'История',
    fgosLevel: 'ООО (5-9)',
    standardName: 'ФГОС ООО · ФОП ООО · ФРП по истории',
    documentVersion: 'ФРП История 5–9 классы (ред. 2025 г.)',
    schoolYear: '2025/2026',
    fopGrade: '8',
    frpSection: 'История России (8 класс): Отечественная война 1812 года. Бородинское сражение. Народный характер войны.',
    keywords: ['отечественная война 1812', 'бородино', 'кутузов', 'наполеон', 'тарутинский'],
    fipiCodes: ['ОГЭ История: 2.3', 'ЕГЭ История: 2.5'],
    vprTasks: ['ВПР История 8 кл.: задания 3, 5, 7'],
    officialUrl: 'https://edsoo.ru/rabochie-programmy/',
    notes: 'Изучается непосредственно перед темой Заграничных походов 1813–1814 гг.',
  },
  {
    id: 'social-law-ooo',
    subject: 'Обществознание',
    fgosLevel: 'ООО (5-9)',
    standardName: 'ФГОС ООО · ФОП ООО · ФРП по обществознанию',
    documentVersion: 'ФРП Обществознание 6–9 классы (ред. 2025 г.)',
    schoolYear: '2025/2026',
    fopGrade: '9',
    frpSection: 'Правовое регулирование общественных отношений. Конституция РФ, права и обязанности граждан.',
    keywords: ['право', 'конституция', 'государство', 'закон', 'правонарушение', 'гражданин'],
    fipiCodes: ['ОГЭ Обществознание: 5.1–5.8 (Сфера права)'],
    vprTasks: ['ВПР Обществознание 8–9 кл.: анализ правовых ситуаций'],
    officialUrl: 'https://edsoo.ru/rabochie-programmy/',
    notes: 'С учётом обновления учебного плана ФОП ООО по обществознанию (изучение в 8–9 классах).',
  },
  {
    id: 'math-quadratic-ooo',
    subject: 'Математика',
    fgosLevel: 'ООО (5-9)',
    standardName: 'ФГОС ООО · ФОП ООО · ФРП по математике (Алгебра)',
    documentVersion: 'ФРП Математика 5–9 классы (ред. 2025 г.)',
    schoolYear: '2025/2026',
    fopGrade: '8',
    frpSection: 'Алгебра (8 класс): Квадратные уравнения. Формула корней, теорема Виета, решение текстовых задач.',
    keywords: ['квадратные уравнения', 'дискриминант', 'виета', 'квадратный трёхчлен'],
    fipiCodes: ['ОГЭ Математика: 3.1 (Уравнения и неравенства)'],
    vprTasks: ['ВПР Математика 8 кл.: задания 4, 8, 12'],
    officialUrl: 'https://edsoo.ru/rabochie-programmy/',
    notes: 'Ключевой раздел алгебры 8 класса базового и углублённого уровней.',
  },
  {
    id: 'physics-newton-ooo',
    subject: 'Физика',
    fgosLevel: 'ООО (5-9)',
    standardName: 'ФГОС ООО · ФОП ООО · ФРП по физике',
    documentVersion: 'ФРП Физика 7–9 классы (ред. 2025 г.)',
    schoolYear: '2025/2026',
    fopGrade: '9',
    frpSection: 'Механические явления (9 класс): Законы Ньютона. Силы в механике. Импульс и энергия.',
    keywords: ['ньютон', 'динамика', 'инерция', 'ускорение', 'сила трения', 'импульс'],
    fipiCodes: ['ОГЭ Физика: 1.2 (Динамика)', 'ЕГЭ Физика: 1.2'],
    vprTasks: ['ВПР Физика 8–9 кл.: экспериментальные и расчётные задачи'],
    officialUrl: 'https://edsoo.ru/rabochie-programmy/',
    notes: 'Требует опоры на физическую модель, эксперимент и оценку погрешностей.',
  },
  {
    id: 'bio-cell-ooo',
    subject: 'Биология',
    fgosLevel: 'ООО (5-9)',
    standardName: 'ФГОС ООО · ФОП ООО · ФРП по биологии',
    documentVersion: 'ФРП Биология 5–9 классы (ред. 2025 г.)',
    schoolYear: '2025/2026',
    fopGrade: '9',
    frpSection: 'Биология (9 класс): Строение и жизнедеятельность клетки / Организм человека и системы органов.',
    keywords: ['клетка', 'фотосинтез', 'дыхание', 'эволюция', 'генетика', 'нервная система', 'кровообращение'],
    fipiCodes: ['ОГЭ Биология: 2.1–2.4 / 4.1–4.5'],
    vprTasks: ['ВПР Биология 8–9 кл.: классификация и связь структуры с функцией'],
    officialUrl: 'https://edsoo.ru/rabochie-programmy/',
    notes: 'Опора на установление связи строения и функции биологических систем.',
  },
  {
    id: 'lit-19c-ooo',
    subject: 'Литература',
    fgosLevel: 'ООО (5-9)',
    standardName: 'ФГОС ООО · ФОП ООО · ФРП по литературе',
    documentVersion: 'ФРП Литература 5–9 классы (ред. 2025 г.)',
    schoolYear: '2025/2026',
    fopGrade: '9',
    frpSection: 'Русская литература XIX века (9 класс): А. С. Грибоедов, А. С. Пушкин, М. Ю. Лермонтов, Н. В. Гоголь.',
    keywords: ['онегин', 'печорин', 'герой нашего времени', 'мертвые души', 'горе от ума', 'пушкин', 'лермонтов', 'гоголь'],
    fipiCodes: ['ОГЭ Литература: 2.1–2.4 (Русская литература первой половины XIX в.)'],
    vprTasks: ['ВПР Литература: анализ художественного текста с опорой на цитаты'],
    officialUrl: 'https://edsoo.ru/rabochie-programmy/',
    notes: 'Требует доказательности цитатами из художественного текста и анализа авторской позиции.',
  },
  {
    id: 'geo-russia-ooo',
    subject: 'География',
    fgosLevel: 'ООО (5-9)',
    standardName: 'ФГОС ООО · ФОП ООО · ФРП по географии',
    documentVersion: 'ФРП География 5–9 классы (ред. 2025 г.)',
    schoolYear: '2025/2026',
    fopGrade: '8',
    frpSection: 'География России (8 класс): Природа России, климат, внутренние воды и природные зоны.',
    keywords: ['климат россии', 'природные зоны', 'рельеф', 'почвы', 'реки россии', 'атмосфера'],
    fipiCodes: ['ОГЭ География: 3.1–3.4 (Природа России)'],
    vprTasks: ['ВПР География 8 кл.: работа с картой и климатограммами'],
    officialUrl: 'https://edsoo.ru/rabochie-programmy/',
    notes: 'Опора на пространственный анализ и интерпретацию тематических карт.',
  },
];

function extractNumericGrade(grade: string): string {
  const m = (grade ?? '').match(/\d+/);
  return m ? m[0] : (grade ?? '').trim();
}

/**
 * Queries the versioned local normative registry first (zero latency, reproducible).
 * Never forcibly overwrites the teacher's selected grade: returns gradeMatchStatus = 'dialogue_needed'
 * when FOP places the topic in another grade, inviting a reasoned dialogue with Aura.
 */
export function lookupLocalNormativeAlignment(params: {
  subject: string;
  topic: string;
  grade: string;
  fgosLevel: FgosLevel;
  includeFipi?: boolean;
  includeVpr?: boolean;
}): NormativeAlignment | null {
  const subjectLower = (params.subject ?? '').trim().toLowerCase();
  const topicLower = (params.topic ?? '').trim().toLowerCase();
  if (!subjectLower || !topicLower) return null;

  let bestEntry: NormativeDbEntry | null = null;
  let bestScore = 0;

  for (const entry of NORMATIVE_DATABASE) {
    if (entry.subject.toLowerCase() !== subjectLower) continue;
    let score = 0;
    for (const kw of entry.keywords) {
      if (topicLower.includes(kw.toLowerCase())) {
        score += kw.length >= 6 ? 3 : 2;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestEntry = entry;
    }
  }

  if (!bestEntry || bestScore < 2) {
    return null;
  }

  const selectedGradeNum = extractNumericGrade(params.grade);
  const fopGradeNum = extractNumericGrade(bestEntry.fopGrade);
  const gradeMatches =
    !selectedGradeNum || !fopGradeNum || selectedGradeNum === fopGradeNum;

  return {
    status: gradeMatches ? 'verified_local_db' : 'dialogue_needed',
    standardName: bestEntry.standardName,
    documentVersion: bestEntry.documentVersion,
    schoolYear: bestEntry.schoolYear,
    frpSection: bestEntry.frpSection,
    fopGrade: bestEntry.fopGrade,
    gradeMatchStatus: gradeMatches ? 'match' : 'dialogue_needed',
    fipiCodes: params.includeFipi !== false ? bestEntry.fipiCodes : [],
    vprTasks: params.includeVpr !== false ? bestEntry.vprTasks : [],
    citations: [
      {
        title: `${bestEntry.documentVersion} (Реестр ФРП)`,
        url: bestEntry.officialUrl,
      },
      {
        title: 'Официальный портал ФИПИ (кодификаторы ОГЭ/ЕГЭ)',
        url: 'https://fipi.ru/',
      },
    ],
    notes: gradeMatches
      ? bestEntry.notes
      : `В ${bestEntry.documentVersion} эта тема отнесена к ${bestEntry.fopGrade} классу, а у вас выбран ${selectedGradeNum} класс. Класс НЕ изменяется автоматически — уточните контекст (переходная программа, повторение, подготовка к экзамену или авторская РП).`,
    checkedAt: new Date().toISOString(),
  };
}
