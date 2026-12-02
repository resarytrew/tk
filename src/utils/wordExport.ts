import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import type { LessonDraft } from '../types/lesson';
import {
  COMMUNICATION_TONES,
  KEY_FOCUSES,
  PEDAGOGICAL_STYLES,
  PEDAGOGICAL_TECHNOLOGIES,
} from '../data/catalogs';
import { getPrimaryTechnologyById } from '../data/pedagogicalModels';
import { computeAlignmentMatrix, computeHonestTimingReport } from '../domain/lessonGraph';
import { evaluateQualityPassport } from '../domain/qualityPassport';
import { formatSourceAttributionLine } from './lessonTextExport';
import {
  calculateGradeScale,
  calculateMaxRubricPoints,
  sanitizeFilename,
} from './lessonLogic';

const BORDER_COLOR = 'CBD5E1';
const HEADER_FILL = 'FEF3C7';
const SUBHEADER_FILL = 'F8FAFC';

function cellBorders() {
  return {
    top: { style: BorderStyle.SINGLE, size: 4, color: BORDER_COLOR },
    bottom: { style: BorderStyle.SINGLE, size: 4, color: BORDER_COLOR },
    left: { style: BorderStyle.SINGLE, size: 4, color: BORDER_COLOR },
    right: { style: BorderStyle.SINGLE, size: 4, color: BORDER_COLOR },
  };
}

function p(
  text: string,
  opts?: { bold?: boolean; italic?: boolean; size?: number; color?: string; spaceAfter?: number }
) {
  return new Paragraph({
    spacing: { after: opts?.spaceAfter ?? 80, line: 276 },
    children: [
      new TextRun({
        text: text || '—',
        bold: opts?.bold,
        italics: opts?.italic,
        size: opts?.size ?? 20,
        color: opts?.color ?? '1E293B',
        font: 'Calibri',
      }),
    ],
  });
}

function sectionHeading(text: string) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 220, after: 110 },
    children: [
      new TextRun({
        text,
        bold: true,
        size: 26,
        color: '0F172A',
        font: 'Calibri',
      }),
    ],
  });
}

function makeCell(
  content: string | Paragraph[],
  opts?: { bold?: boolean; fill?: string; widthPct?: number }
) {
  const children =
    typeof content === 'string'
      ? [p(content, { bold: opts?.bold, spaceAfter: 40 })]
      : content;
  return new TableCell({
    borders: cellBorders(),
    shading: opts?.fill
      ? { type: ShadingType.CLEAR, color: 'auto', fill: opts.fill }
      : undefined,
    width: opts?.widthPct
      ? { size: opts.widthPct, type: WidthType.PERCENTAGE }
      : undefined,
    margins: { top: 90, bottom: 90, left: 130, right: 130 },
    children,
  });
}

function bulletParagraphs(items: string[]): Paragraph[] {
  if (!items.length) return [p('—', { spaceAfter: 40 })];
  return items.map(
    (item) =>
      new Paragraph({
        spacing: { after: 50, line: 260 },
        children: [
          new TextRun({ text: '• ', bold: true, size: 20, color: 'B45309', font: 'Calibri' }),
          new TextRun({ text: item, size: 20, color: '1E293B', font: 'Calibri' }),
        ],
      })
  );
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * EXPORT 1: Full Teacher Technological Map (.docx)
 */
export function buildLessonDocxDocument(draft: LessonDraft): Document {
  const styleLabel =
    PEDAGOGICAL_STYLES.find((s) => s.id === draft.agent.style)?.title ?? draft.agent.style;
  const toneLabel =
    COMMUNICATION_TONES.find((t) => t.id === draft.agent.tone)?.title ?? draft.agent.tone;
  const focusLabel =
    KEY_FOCUSES.find((f) => f.id === draft.agent.focus)?.title ?? draft.agent.focus;
  const primaryTech = getPrimaryTechnologyById(draft.primaryTechnologyId);
  const techLabels = (draft.technologies ?? [])
    .map((id) => PEDAGOGICAL_TECHNOLOGIES.find((t) => t.id === id)?.name ?? id)
    .join(', ');

  const passport = evaluateQualityPassport(draft);
  const timing = computeHonestTimingReport(draft);
  const matrix = computeAlignmentMatrix(draft);

  const passportRows: [string, string][] = [
    ['Учебный предмет', draft.subject || '—'],
    [
      'Класс и длительность',
      `${draft.parameters.grade || '—'} класс · ${draft.parameters.durationMinutes} мин (честный бюджет активностей: ${timing.activitiesMinutes} мин)`,
    ],
    ['Тема урока', draft.parameters.topic || '—'],
    ['Тип урока', draft.fgosExtras.lessonType || 'Урок открытия нового знания'],
    ['Уровень изучения', draft.parameters.level === 'advanced' ? 'Продвинутый (углублённый)' : 'Базовый'],
    ['УМК', draft.parameters.umk || '—'],
    [
      'Требования стандартов (ФГОС/ФОП)',
      [
        draft.parameters.fgosLevel,
        draft.parameters.includeFipi ? 'Учёт кодификатора ФИПИ (ОГЭ/ЕГЭ)' : null,
        draft.parameters.includeVpr ? 'Учёт заданий ВПР' : null,
        draft.parameters.inclusiveClass ? 'Инклюзивный класс (адаптация)' : null,
      ]
        .filter(Boolean)
        .join(' · '),
    ],
    ...(draft.parameters.normativeAlignment
      ? [
          [
            `Нормативная сверка (${draft.parameters.normativeAlignment.schoolYear})`,
            `${draft.parameters.normativeAlignment.standardName} (${draft.parameters.normativeAlignment.documentVersion}). Раздел ФРП: ${draft.parameters.normativeAlignment.frpSection || '—'}${
              draft.parameters.normativeAlignment.fipiCodes.length
                ? ` · ФИПИ: ${draft.parameters.normativeAlignment.fipiCodes.join('; ')}`
                : ''
            }`,
          ] as [string, string],
        ]
      : []),
    ['Ведущая технология (структура)', primaryTech.name],
    ['Дополнительные технологии', techLabels || '—'],
    ['Профиль проектирования', `${styleLabel} стиль · ${toneLabel} тон · Фокус: ${focusLabel}`],
    ['Сверхзадача (воспитательный идеал)', draft.parameters.superObjective || '—'],
    ...(draft.parameters.valueOrientations?.trim()
      ? [['Ценностные ориентиры (ФОП)', draft.parameters.valueOrientations] as [string, string]]
      : []),
    ...(draft.parameters.workProgramRequirements?.trim()
      ? [['Требования рабочей программы (ФРП)', draft.parameters.workProgramRequirements] as [string, string]]
      : []),
    ...(draft.parameters.textbookParagraph?.trim()
      ? [['Опора на параграф учебника', draft.parameters.textbookParagraph] as [string, string]]
      : []),
    ['Главная цель урока', draft.goals.mainGoal || '—'],
    ['Образовательная задача', draft.goals.educationalTask || '—'],
    ['Развивающая задача', draft.goals.developmentalTask || '—'],
    ['Воспитательная задача', draft.goals.upbringingTask || '—'],
    [
      'Оборудование и ресурсы',
      [...draft.fgosExtras.equipment, ...draft.fgosExtras.digitalResources].join('; ') || '—',
    ],
    ['Паспорт качества (L1–L4)', `${passport.overallStatus}: ${passport.overallLabel}`],
  ];

  const passportTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: passportRows.map(
      ([label, value]) =>
        new TableRow({
          children: [
            makeCell(label, { bold: true, fill: SUBHEADER_FILL, widthPct: 30 }),
            makeCell(value, { widthPct: 70 }),
          ],
        })
    ),
  });

  const resultsTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: [
          makeCell('Предметные результаты', { bold: true, fill: HEADER_FILL, widthPct: 34 }),
          makeCell('Метапредметные результаты (УУД)', { bold: true, fill: HEADER_FILL, widthPct: 36 }),
          makeCell('Личностные результаты', { bold: true, fill: HEADER_FILL, widthPct: 30 }),
        ],
      }),
      new TableRow({
        children: [
          makeCell(bulletParagraphs(draft.goals.subjectResults), { widthPct: 34 }),
          makeCell(
            [
              p('Познавательные:', { bold: true, spaceAfter: 30 }),
              ...bulletParagraphs(draft.goals.cognitiveUud),
              p('Регулятивные:', { bold: true, spaceAfter: 30 }),
              ...bulletParagraphs(draft.goals.regulatoryUud),
              p('Коммуникативные:', { bold: true, spaceAfter: 30 }),
              ...bulletParagraphs(draft.goals.communicativeUud),
            ],
            { widthPct: 36 }
          ),
          makeCell(bulletParagraphs(draft.goals.personalResults), { widthPct: 30 }),
        ],
      }),
    ],
  });

  const stagesTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: [
          makeCell('Этап урока и время', { bold: true, fill: HEADER_FILL, widthPct: 16 }),
          makeCell('Деятельность учителя', { bold: true, fill: HEADER_FILL, widthPct: 24 }),
          makeCell('Деятельность обучающихся', { bold: true, fill: HEADER_FILL, widthPct: 24 }),
          makeCell('Методы, приёмы и формы работы', { bold: true, fill: HEADER_FILL, widthPct: 16 }),
          makeCell('Формируемые УУД и результат', { bold: true, fill: HEADER_FILL, widthPct: 20 }),
        ],
      }),
      ...(draft.stages.length
        ? draft.stages.map(
            (stage) =>
              new TableRow({
                children: [
                  makeCell(
                    [
                      p(stage.title, { bold: true, spaceAfter: 30 }),
                      ...(stage.stageGoal
                        ? [p(`Цель: ${stage.stageGoal}`, { size: 18, color: '475569', spaceAfter: 30 })]
                        : []),
                      p(`${stage.durationMinutes} мин`, { italic: true, color: 'B45309', spaceAfter: 0 }),
                    ],
                    { widthPct: 16 }
                  ),
                  makeCell(stage.teacherActivity, { widthPct: 24 }),
                  makeCell(stage.studentActivity, { widthPct: 24 }),
                  makeCell(
                    [
                      p(stage.methodUsed, { bold: true, spaceAfter: 30 }),
                      p(`Форма: ${stage.workForm}`, { italic: true, spaceAfter: 0 }),
                    ],
                    { widthPct: 16 }
                  ),
                  makeCell(
                    [
                      p(stage.uudFormed, { spaceAfter: 40 }),
                      p(`Результат: ${stage.expectedOutcome}`, { italic: true, spaceAfter: 0 }),
                    ],
                    { widthPct: 20 }
                  ),
                ],
              })
          )
        : [
            new TableRow({
              children: [makeCell('Этапы урока не заполнены', { widthPct: 100 })],
            }),
          ]),
    ],
  });

  const maxPoints = calculateMaxRubricPoints(draft.materials.criteria);
  const scale = calculateGradeScale(maxPoints);

  const criteriaTable =
    draft.materials.criteria.length > 0
      ? new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              tableHeader: true,
              children: [
                makeCell('Критерий и продукт', { bold: true, fill: HEADER_FILL, widthPct: 20 }),
                makeCell('Высокий (макс.)', { bold: true, fill: HEADER_FILL, widthPct: 22 }),
                makeCell('Базовый', { bold: true, fill: HEADER_FILL, widthPct: 22 }),
                makeCell('Начальный', { bold: true, fill: HEADER_FILL, widthPct: 18 }),
                makeCell('0 баллов', { bold: true, fill: HEADER_FILL, widthPct: 18 }),
              ],
            }),
            ...draft.materials.criteria.map(
              (c) =>
                new TableRow({
                  children: [
                    makeCell(
                      `${c.criterion} (до ${c.maxPoints} б.)${c.assessedProduct ? `\nПродукт: ${c.assessedProduct}` : ''}`,
                      { bold: true, widthPct: 20 }
                    ),
                    makeCell(c.levelHigh, { widthPct: 22 }),
                    makeCell(c.levelMedium, { widthPct: 22 }),
                    makeCell(c.levelLow, { widthPct: 18 }),
                    makeCell(c.levelZero || 'Критерий не выполнен', { widthPct: 18 }),
                  ],
                })
            ),
          ],
        })
      : null;

  const didacticBlocks: (Paragraph | Table)[] = [];

  if (draft.materials.worksheetTasks.length > 0) {
    didacticBlocks.push(sectionHeading('Приложение 1. Дидактические материалы и рабочий лист (версия учителя)'));
    draft.materials.worksheetTasks.forEach((task) => {
      didacticBlocks.push(p(`[${task.level}] ${task.title}`, { bold: true, spaceAfter: 40 }));
      if (task.sourceRecord) {
        didacticBlocks.push(
          p(`Атрибуция источника: ${formatSourceAttributionLine(task.sourceRecord)}`, {
            italic: true,
            size: 18,
            color: '475569',
            spaceAfter: 30,
          })
        );
      }
      didacticBlocks.push(p(task.instruction, { spaceAfter: 40 }));
      if (task.sourceMaterial?.trim()) {
        didacticBlocks.push(
          p(`Исходный материал: ${task.sourceMaterial.trim()}`, {
            size: 19,
            color: '334155',
            spaceAfter: 40,
          })
        );
      }
      if (task.studentResponseFormat?.trim()) {
        didacticBlocks.push(
          p(`Формат ответа ученика: ${task.studentResponseFormat.trim()}`, {
            size: 19,
            color: '334155',
            spaceAfter: 40,
          })
        );
      }
      if (task.answerHint) {
        didacticBlocks.push(
          p(`Ключ / ориентир для учителя: ${task.answerHint}`, {
            italic: true,
            color: '475569',
            spaceAfter: 120,
          })
        );
      }
    });
  }

  if (draft.materials.groupActivityTitle || draft.materials.groupActivityDescription) {
    didacticBlocks.push(
      p(`Групповая / практическая активность: ${draft.materials.groupActivityTitle}`, {
        bold: true,
        spaceAfter: 40,
      }),
      p(draft.materials.groupActivityDescription, { spaceAfter: 120 })
    );
  }

  if (draft.materials.glossary.length > 0) {
    didacticBlocks.push(p('Ключевые понятия (глоссарий):', { bold: true, spaceAfter: 60 }));
    draft.materials.glossary.forEach((g) => {
      didacticBlocks.push(p(`${g.term} — ${g.definition}`, { spaceAfter: 50 }));
    });
  }

  if (draft.materials.miniQuiz.length > 0) {
    didacticBlocks.push(p('Мини-проверка (экспресс-тест):', { bold: true, spaceAfter: 60 }));
    draft.materials.miniQuiz.forEach((q, idx) => {
      didacticBlocks.push(p(`${idx + 1}. ${q.question}`, { bold: true, spaceAfter: 30 }));
      didacticBlocks.push(p(`Варианты: ${q.options.join(' | ')}`, { spaceAfter: 30 }));
      didacticBlocks.push(
        p(`Правильный ответ: ${q.correctAnswer}`, { italic: true, color: '047857', spaceAfter: 90 })
      );
    });
  }

  if (criteriaTable) {
    didacticBlocks.push(sectionHeading('Приложение 2. Критерии оценивания и шкала перевода баллов'));
    didacticBlocks.push(criteriaTable);
    if (scale.length > 0) {
      didacticBlocks.push(
        p(
          `Шкала перевода (максимум ${maxPoints} б.): ` +
            scale.map((b) => `${b.grade}: ${b.minPoints}–${b.maxPoints} б.`).join(' · '),
          { bold: true, spaceAfter: 100 }
        )
      );
    }
  }

  didacticBlocks.push(sectionHeading('Приложение 3. Система рефлексии и домашнее задание'));
  didacticBlocks.push(
    p(`Приём рефлексии: ${draft.materials.reflection.techniqueName} (${draft.materials.reflection.format})`, {
      bold: true,
      spaceAfter: 60,
    }),
    ...bulletParagraphs(draft.materials.reflection.prompts),
    p(`Методическая заметка: ${draft.materials.reflection.teacherNote}`, {
      italic: true,
      color: '475569',
      spaceAfter: 120,
    }),
    p(`Домашнее задание (базовый уровень): ${draft.materials.homeworkBasic || '—'}`, { spaceAfter: 60 }),
    p(`Домашнее задание (творческий уровень): ${draft.materials.homeworkCreative || '—'}`, { spaceAfter: 120 })
  );

  if ((draft.materials.advancedMaterials ?? []).length > 0) {
    didacticBlocks.push(sectionHeading('Приложение 1Б. Интерактивные и ТРИЗ-инструменты'));
    draft.materials.advancedMaterials.forEach((am) => {
      didacticBlocks.push(p(am.title, { bold: true, spaceAfter: 40 }));
      if (am.summary) didacticBlocks.push(p(am.summary, { italic: true, spaceAfter: 50 }));
      am.sections.forEach((sec) => {
        didacticBlocks.push(p(sec.heading, { bold: true, color: 'B45309', spaceAfter: 30 }));
        didacticBlocks.push(...bulletParagraphs(sec.items));
      });
      if (am.teacherGuide) {
        didacticBlocks.push(
          p(`Методическая рекомендация: ${am.teacherGuide}`, {
            italic: true,
            color: '475569',
            spaceAfter: 100,
          })
        );
      }
    });
  }

  if (matrix.length > 0) {
    didacticBlocks.push(sectionHeading('Приложение 4. Матрица согласованности (вычисляемая по ID)'));
    didacticBlocks.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            tableHeader: true,
            children: [
              makeCell('Результат (ID)', { bold: true, fill: HEADER_FILL, widthPct: 35 }),
              makeCell('Активности', { bold: true, fill: HEADER_FILL, widthPct: 20 }),
              makeCell('Задания', { bold: true, fill: HEADER_FILL, widthPct: 15 }),
              makeCell('Критерии', { bold: true, fill: HEADER_FILL, widthPct: 15 }),
              makeCell('Статус', { bold: true, fill: HEADER_FILL, widthPct: 15 }),
            ],
          }),
          ...matrix.map(
            (row) =>
              new TableRow({
                children: [
                  makeCell(`${row.outcomeId}: ${row.outcomeText}`, { widthPct: 35 }),
                  makeCell(row.activities.map((a) => a.id).join(', ') || '—', { widthPct: 20 }),
                  makeCell(row.tasks.map((t) => t.id).join(', ') || '—', { widthPct: 15 }),
                  makeCell(row.criteria.map((c) => c.id).join(', ') || '—', { widthPct: 15 }),
                  makeCell(row.linkStatus, { widthPct: 15 }),
                ],
              })
          ),
        ],
      })
    );
  }

  const conceptBlocks: (Paragraph | Table)[] = [];
  const hasConcept =
    draft.concept?.lessonMetaphor ||
    draft.concept?.mainConflict ||
    draft.concept?.problemQuestion ||
    draft.concept?.bigIdea;
  if (hasConcept) {
    conceptBlocks.push(sectionHeading('1Б. Концепция урока (Understanding by Design)'));
    conceptBlocks.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          ['Метафора урока', draft.concept.lessonMetaphor || '—'],
          ['Ключевое противоречие', draft.concept.mainConflict || '—'],
          ['Проблемный вопрос', draft.concept.problemQuestion || '—'],
          ['Большая идея (UbD)', draft.concept.bigIdea || '—'],
        ].map(
          ([label, val]) =>
            new TableRow({
              children: [
                makeCell(label, { bold: true, fill: SUBHEADER_FILL, widthPct: 30 }),
                makeCell(val, { widthPct: 70 }),
              ],
            })
        ),
      })
    );
  }

  const subjectCoreBlocks: (Paragraph | Table)[] = [];
  const sc = draft.subjectContent;
  if (
    sc &&
    (sc.keyConcepts.length > 0 ||
      sc.keyPersonalities.length > 0 ||
      sc.keyDates.length > 0 ||
      sc.lessonPlanOutline.length > 0)
  ) {
    subjectCoreBlocks.push(sectionHeading('2Б. Предметное ядро урока'));
    subjectCoreBlocks.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              makeCell('Ключевые понятия', { bold: true, fill: SUBHEADER_FILL, widthPct: 26 }),
              makeCell(sc.keyConcepts.join(', ') || '—', { widthPct: 74 }),
            ],
          }),
          new TableRow({
            children: [
              makeCell('Ключевые личности / авторы', { bold: true, fill: SUBHEADER_FILL, widthPct: 26 }),
              makeCell(sc.keyPersonalities.join('; ') || '—', { widthPct: 74 }),
            ],
          }),
          new TableRow({
            children: [
              makeCell('Ключевые даты / законы / вехи', { bold: true, fill: SUBHEADER_FILL, widthPct: 26 }),
              makeCell(bulletParagraphs(sc.keyDates), { widthPct: 74 }),
            ],
          }),
          new TableRow({
            children: [
              makeCell('План изучения нового материала', { bold: true, fill: SUBHEADER_FILL, widthPct: 26 }),
              makeCell(bulletParagraphs(sc.lessonPlanOutline), { widthPct: 74 }),
            ],
          }),
          ...(sc.validatorNotes?.length > 0
            ? [
                new TableRow({
                  children: [
                    makeCell('Методические предупреждения', {
                      bold: true,
                      fill: SUBHEADER_FILL,
                      widthPct: 26,
                    }),
                    makeCell(bulletParagraphs(sc.validatorNotes), { widthPct: 74 }),
                  ],
                }),
              ]
            : []),
        ],
      })
    );
  }

  return new Document({
    creator: 'Техкарта AI',
    title: `Технологическая карта урока — ${draft.parameters.topic || draft.subject}`,
    description: 'Технологическая карта урока по ФГОС',
    sections: [
      {
        properties: {
          page: {
            size: { orientation: PageOrientation.LANDSCAPE },
            margin: { top: 720, right: 720, bottom: 720, left: 720 },
          },
        },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 80 },
            children: [
              new TextRun({
                text: 'ТЕХНОЛОГИЧЕСКАЯ КАРТА УРОКА ПО ФГОС',
                bold: true,
                size: 30,
                color: '0F172A',
                font: 'Calibri',
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 220 },
            children: [
              new TextRun({
                text: `${draft.subject || 'Предмет'} · ${draft.parameters.grade || '—'} класс · «${draft.parameters.topic || 'Без темы'}»`,
                size: 22,
                color: '475569',
                font: 'Calibri',
              }),
            ],
          }),
          sectionHeading('1. Паспорт урока'),
          passportTable,
          ...conceptBlocks,
          sectionHeading('2. Планируемые результаты обучения'),
          resultsTable,
          ...subjectCoreBlocks,
          sectionHeading('3. Технологическая карта хода урока'),
          stagesTable,
          ...didacticBlocks,
        ],
      },
    ],
  });
}

export async function exportLessonToWord(draft: LessonDraft): Promise<string> {
  const doc = buildLessonDocxDocument(draft);
  const blob = await Packer.toBlob(doc);
  const filename = sanitizeFilename(draft.subject, draft.parameters.grade, draft.parameters.topic);
  triggerDownload(blob, filename);
  return filename;
}

/**
 * EXPORT 2: Clean Student Worksheet (.docx) — ZERO teacher answer keys!
 */
export function buildStudentWorksheetDocxDocument(draft: LessonDraft): Document {
  const children: (Paragraph | Table)[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [
        new TextRun({
          text: 'РАБОЧИЙ ЛИСТ УЧЕНИКА',
          bold: true,
          size: 30,
          color: '0F172A',
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 120 },
      children: [
        new TextRun({
          text: `${draft.subject || 'Предмет'} · ${draft.parameters.grade || '—'} класс · «${draft.parameters.topic || 'Тема урока'}»`,
          size: 22,
          color: '475569',
          font: 'Calibri',
        }),
      ],
    }),
    p('Фамилия, имя: _____________________________________   Дата: _______________', {
      spaceAfter: 160,
    }),
  ];

  if (draft.concept?.problemQuestion?.trim()) {
    children.push(
      p(`Главный вопрос урока: ${draft.concept.problemQuestion.trim()}`, {
        bold: true,
        color: 'B45309',
        spaceAfter: 140,
      })
    );
  }

  if (draft.entryDiagnostic?.prompt?.trim()) {
    children.push(sectionHeading('Разминка в начале урока'));
    children.push(p(draft.entryDiagnostic.prompt.trim(), { spaceAfter: 120 }));
  }

  if (draft.materials.worksheetTasks.length > 0) {
    children.push(sectionHeading('Задания для работы на уроке'));
    draft.materials.worksheetTasks.forEach((task, idx) => {
      children.push(p(`Задание ${idx + 1}. ${task.title} [${task.level}]`, { bold: true, spaceAfter: 40 }));
      if (task.sourceRecord) {
        children.push(
          p(`Источник: ${formatSourceAttributionLine(task.sourceRecord)}`, {
            italic: true,
            size: 18,
            color: '475569',
            spaceAfter: 30,
          })
        );
      }
      if (task.sourceMaterial?.trim()) {
        children.push(p(task.sourceMaterial.trim(), { size: 19, color: '334155', spaceAfter: 50 }));
      }
      children.push(p(task.instruction, { spaceAfter: 40 }));
      if (task.studentResponseFormat?.trim()) {
        children.push(
          p(`Формат ответа: ${task.studentResponseFormat.trim()}`, { italic: true, spaceAfter: 50 })
        );
      }
      children.push(
        p('Ответ: ________________________________________________________________________', {
          spaceAfter: 40,
        }),
        p('_______________________________________________________________________________', {
          spaceAfter: 120,
        })
      );
    });
  }

  const inLessonTools = (draft.materials.advancedMaterials ?? []).filter(
    (m) => m.integrationMode !== 'optional_extra'
  );
  if (inLessonTools.length > 0) {
    children.push(sectionHeading('Аналитические схемы'));
    inLessonTools.forEach((item) => {
      children.push(p(item.title, { bold: true, spaceAfter: 40 }));
      if (item.frayerQuadrants) {
        children.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [
                  makeCell(`Определение понятия «${item.frayerQuadrants.term}»:\n\n\n`, { widthPct: 50 }),
                  makeCell('Существенные признаки:\n\n\n', { widthPct: 50 }),
                ],
              }),
              new TableRow({
                children: [
                  makeCell('Примеры:\n\n\n', { widthPct: 50 }),
                  makeCell('Не-примеры (что НЕ относится):\n\n\n', { widthPct: 50 }),
                ],
              }),
            ],
          })
        );
      } else if (item.fishboneData) {
        children.push(p(`Проблема (голова): ${item.fishboneData.problem}`, { bold: true, spaceAfter: 40 }));
        children.push(p(`Причины: ${item.fishboneData.causes.join('; ') || '—'}`, { spaceAfter: 40 }));
        children.push(p(`Факты: ${item.fishboneData.facts.join('; ') || '—'}`, { spaceAfter: 40 }));
        children.push(
          p(`Твой вывод (хвост): ${item.fishboneData.openStudentPrompt || 'Сформулируй вывод:'}`, {
            bold: true,
            spaceAfter: 40,
          }),
          p('_______________________________________________________________________________', {
            spaceAfter: 100,
          })
        );
      } else {
        item.sections.forEach((sec) => {
          children.push(p(sec.heading, { bold: true, spaceAfter: 30 }));
          children.push(...bulletParagraphs(sec.items));
        });
      }
    });
  }

  if (draft.materials.miniQuiz.length > 0) {
    children.push(sectionHeading('Проверь себя'));
    draft.materials.miniQuiz.forEach((q, idx) => {
      children.push(p(`${idx + 1}. ${q.question}`, { bold: true, spaceAfter: 30 }));
      children.push(
        p(
          q.options.map((opt, i) => `${String.fromCharCode(65 + i)}) ${opt}`).join('   |   '),
          { spaceAfter: 70 }
        )
      );
    });
  }

  if (draft.materials.reflection.prompts.length > 0) {
    children.push(sectionHeading(`Рефлексия (${draft.materials.reflection.techniqueName || 'Итоги'})`));
    draft.materials.reflection.prompts.forEach((prompt) => {
      children.push(p(`${prompt} ________________________________________________`, { spaceAfter: 60 }));
    });
  }

  children.push(sectionHeading('Домашнее задание'));
  children.push(p(`Обязательное: ${draft.materials.homeworkBasic || '—'}`, { spaceAfter: 50 }));
  if (draft.materials.homeworkCreative?.trim()) {
    children.push(p(`Творческое (по желанию): ${draft.materials.homeworkCreative.trim()}`, { spaceAfter: 80 }));
  }

  return new Document({
    creator: 'Техкарта AI',
    title: `Рабочий лист ученика — ${draft.parameters.topic || draft.subject}`,
    sections: [
      {
        properties: {
          page: {
            size: { orientation: PageOrientation.PORTRAIT },
            margin: { top: 720, right: 720, bottom: 720, left: 720 },
          },
        },
        children,
      },
    ],
  });
}

export async function exportStudentWorksheetToWord(draft: LessonDraft): Promise<string> {
  const doc = buildStudentWorksheetDocxDocument(draft);
  const blob = await Packer.toBlob(doc);
  const base = sanitizeFilename(draft.subject, draft.parameters.grade, draft.parameters.topic).replace(
    /\.docx$/i,
    ''
  );
  const filename = `${base}_rabochij_list_uchenika.docx`;
  triggerDownload(blob, filename);
  return filename;
}

/**
 * EXPORT 3: Assessment Sheet (.docx) — 0-point criteria rubric + grade scale + feedback sheet
 */
export function buildAssessmentSheetDocxDocument(draft: LessonDraft): Document {
  const maxPoints = calculateMaxRubricPoints(draft.materials.criteria);
  const scale = calculateGradeScale(maxPoints);

  const table = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: [
          makeCell('Критерий и оцениваемый продукт', { bold: true, fill: HEADER_FILL, widthPct: 22 }),
          makeCell('Высокий (макс.)', { bold: true, fill: HEADER_FILL, widthPct: 22 }),
          makeCell('Базовый', { bold: true, fill: HEADER_FILL, widthPct: 20 }),
          makeCell('Начальный', { bold: true, fill: HEADER_FILL, widthPct: 18 }),
          makeCell('0 баллов', { bold: true, fill: HEADER_FILL, widthPct: 18 }),
        ],
      }),
      ...draft.materials.criteria.map(
        (c) =>
          new TableRow({
            children: [
              makeCell(
                `${c.criterion} (до ${c.maxPoints} б.)${c.assessedProduct ? `\nПродукт: ${c.assessedProduct}` : ''}`,
                { bold: true, widthPct: 22 }
              ),
              makeCell(c.levelHigh, { widthPct: 22 }),
              makeCell(c.levelMedium, { widthPct: 20 }),
              makeCell(c.levelLow, { widthPct: 18 }),
              makeCell(c.levelZero || 'Критерий не выполнен', { widthPct: 18 }),
            ],
          })
      ),
    ],
  });

  return new Document({
    creator: 'Техкарта AI',
    title: `Лист оценивания — ${draft.parameters.topic || draft.subject}`,
    sections: [
      {
        properties: {
          page: {
            size: { orientation: PageOrientation.LANDSCAPE },
            margin: { top: 720, right: 720, bottom: 720, left: 720 },
          },
        },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 120 },
            children: [
              new TextRun({
                text: `ЛИСТ КРИТЕРИАЛЬНОГО ОЦЕНИВАНИЯ · ${draft.subject || ''} (${draft.parameters.grade || '—'} кл.)`,
                bold: true,
                size: 28,
                color: '0F172A',
                font: 'Calibri',
              }),
            ],
          }),
          p(`Тема: «${draft.parameters.topic || '—'}» · Максимум баллов: ${maxPoints}`, {
            bold: true,
            spaceAfter: 120,
          }),
          table,
          sectionHeading('Шкала перевода баллов в отметку'),
          p(
            scale.map((b) => `Отметка «${b.grade}»: ${b.minPoints}–${b.maxPoints} б.`).join('   ·   ') ||
              'Добавьте критерии оценивания',
            { bold: true, spaceAfter: 140 }
          ),
          sectionHeading('Бланк обратной связи ученику'),
          p('Что получилось сильнее всего: _________________________________________________________', {
            spaceAfter: 80,
          }),
          p('Точка роста на следующий урок: _______________________________________________________', {
            spaceAfter: 80,
          }),
        ],
      },
    ],
  });
}

export async function exportAssessmentSheetToWord(draft: LessonDraft): Promise<string> {
  const doc = buildAssessmentSheetDocxDocument(draft);
  const blob = await Packer.toBlob(doc);
  const base = sanitizeFilename(draft.subject, draft.parameters.grade, draft.parameters.topic).replace(
    /\.docx$/i,
    ''
  );
  const filename = `${base}_list_ocenivaniya.docx`;
  triggerDownload(blob, filename);
  return filename;
}

/**
 * EXPORT 4: Compact Operational Classroom Desk Card (1–2 pages)
 */
export function buildOperationalCardDocxDocument(draft: LessonDraft): Document {
  const timing = computeHonestTimingReport(draft);
  const navRows = draft.stages.map((stage, idx) => {
    const acts = (draft.learningActivities ?? []).filter((a) => a.stageId === stage.id);
    const actLines =
      acts.length > 0
        ? acts.map((a) => `• [${a.minutes}м] ${a.title}: ${a.studentCognitiveAction || a.teacherAction}`)
        : [`• ${stage.teacherActivity || '—'}`];
    return new TableRow({
      children: [
        makeCell(`${idx + 1}. ${stage.title}\n(${stage.durationMinutes} мин)`, { bold: true, widthPct: 20 }),
        makeCell(actLines.map((l) => p(l, { size: 18, spaceAfter: 25 })), { widthPct: 50 }),
        makeCell(
          `${stage.workForm || '—'}\nПриём: ${stage.methodUsed || '—'}\nИтог: ${stage.expectedOutcome || '—'}`,
          { widthPct: 30 }
        ),
      ],
    });
  });

  const children: (Paragraph | Table)[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 80 },
      children: [
        new TextRun({
          text: `ОПЕРАТИВНАЯ КАРТА НА СТОЛ УЧИТЕЛЯ (${draft.parameters.durationMinutes} МИН)`,
          bold: true,
          size: 26,
          color: '0F172A',
          font: 'Calibri',
        }),
      ],
    }),
    p(
      `${draft.subject || ''} · ${draft.parameters.grade || '—'} кл. · «${draft.parameters.topic || '—'}» · Активностей: ${timing.activitiesMinutes} мин`,
      { bold: true, color: 'B45309', spaceAfter: 80 }
    ),
    p(`Проблемный вопрос: ${draft.concept?.problemQuestion || draft.goals.mainGoal || '—'}`, {
      spaceAfter: 100,
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            makeCell('Этап / мин', { bold: true, fill: HEADER_FILL, widthPct: 20 }),
            makeCell('Ключевые шаги и микрохронометраж', { bold: true, fill: HEADER_FILL, widthPct: 50 }),
            makeCell('Форма / Приём / Выход', { bold: true, fill: HEADER_FILL, widthPct: 30 }),
          ],
        }),
        ...navRows,
      ],
    }),
  ];

  if ((draft.formativeCheckpoints ?? []).length > 0) {
    children.push(sectionHeading('Контрольные точки по ходу урока'));
    (draft.formativeCheckpoints ?? []).forEach((cp) => {
      children.push(
        p(`• ${cp.checkMethod} → Если сигнал: ${cp.adjustmentTrigger}`, { size: 19, spaceAfter: 40 })
      );
    });
  }

  if ((draft.adaptiveBranches ?? []).length > 0) {
    children.push(sectionHeading('Адаптивные ветви (план Б)'));
    draft.adaptiveBranches!.forEach((b) => {
      children.push(
        p(`• [${b.branchMode} / ${b.triggerCondition}]: ${b.adaptationPlan}`, {
          size: 19,
          spaceAfter: 40,
        })
      );
    });
  }

  return new Document({
    creator: 'Техкарта AI',
    title: `Оперативная карта — ${draft.parameters.topic || draft.subject}`,
    sections: [
      {
        properties: {
          page: {
            size: { orientation: PageOrientation.PORTRAIT },
            margin: { top: 540, right: 540, bottom: 540, left: 540 },
          },
        },
        children,
      },
    ],
  });
}

export async function exportOperationalCardToWord(draft: LessonDraft): Promise<string> {
  const doc = buildOperationalCardDocxDocument(draft);
  const blob = await Packer.toBlob(doc);
  const base = sanitizeFilename(draft.subject, draft.parameters.grade, draft.parameters.topic).replace(
    /\.docx$/i,
    ''
  );
  const filename = `${base}_operativnaya_karta.docx`;
  triggerDownload(blob, filename);
  return filename;
}
