import type {
  AdvancedMaterialItem,
  LessonDraft,
  LessonPresentation,
  PresentationSlide,
  PresentationThemeId,
  SlideLayoutType,
} from '../types/lesson';
import { ADVANCED_MATERIAL_CATALOG } from '../data/pedagogicalModels';
import { getDefaultIllustrationForSubject, SLIDE_ILLUSTRATION_PRESETS } from './slideVisuals';

export interface PresentationThemeSpec {
  id: PresentationThemeId;
  name: string;
  description: string;
  isDark: boolean;
  // CSS colors for live 16:9 canvas preview
  canvasBg: string;
  surfaceBg: string;
  borderColor: string;
  titleColor: string;
  bodyColor: string;
  mutedColor: string;
  accentColor: string;
  accentSoftBg: string;
  // Hex colors without '#' for pptxgenjs
  pptxBg: string;
  pptxSurface: string;
  pptxBorder: string;
  pptxTitle: string;
  pptxBody: string;
  pptxMuted: string;
  pptxAccent: string;
  pptxAccentSoft: string;
}

export const PRESENTATION_THEMES: Record<PresentationThemeId, PresentationThemeSpec> = {
  academic_amber: {
    id: 'academic_amber',
    name: 'Академический янтарь',
    description: 'Светлый редакционный стиль с тёплым золотым акцентом',
    isDark: false,
    canvasBg: '#FFFDF8',
    surfaceBg: '#FFFFFF',
    borderColor: '#E2E8F0',
    titleColor: '#0F172A',
    bodyColor: '#334155',
    mutedColor: '#64748B',
    accentColor: '#D97706',
    accentSoftBg: '#FEF3C7',
    pptxBg: 'FFFDF8',
    pptxSurface: 'FFFFFF',
    pptxBorder: 'E2E8F0',
    pptxTitle: '0F172A',
    pptxBody: '334155',
    pptxMuted: '64748B',
    pptxAccent: 'D97706',
    pptxAccentSoft: 'FEF3C7',
  },
  slate_classic: {
    id: 'slate_classic',
    name: 'Классический графит',
    description: 'Строгий университетский макет с кобальтовым акцентом',
    isDark: false,
    canvasBg: '#F8FAFC',
    surfaceBg: '#FFFFFF',
    borderColor: '#CBD5E1',
    titleColor: '#0F172A',
    bodyColor: '#334155',
    mutedColor: '#64748B',
    accentColor: '#1D4ED8',
    accentSoftBg: '#EFF6FF',
    pptxBg: 'F8FAFC',
    pptxSurface: 'FFFFFF',
    pptxBorder: 'CBD5E1',
    pptxTitle: '0F172A',
    pptxBody: '334155',
    pptxMuted: '64748B',
    pptxAccent: '1D4ED8',
    pptxAccentSoft: 'EFF6FF',
  },
  forest_editorial: {
    id: 'forest_editorial',
    name: 'Научный изумруд',
    description: 'Спокойная естественно-научная палитра для высокой читаемости',
    isDark: false,
    canvasBg: '#F7FAF8',
    surfaceBg: '#FFFFFF',
    borderColor: '#D1E3D8',
    titleColor: '#064E3B',
    bodyColor: '#1F2937',
    mutedColor: '#4B5563',
    accentColor: '#059669',
    accentSoftBg: '#ECFDF5',
    pptxBg: 'F7FAF8',
    pptxSurface: 'FFFFFF',
    pptxBorder: 'D1E3D8',
    pptxTitle: '064E3B',
    pptxBody: '1F2937',
    pptxMuted: '4B5563',
    pptxAccent: '059669',
    pptxAccentSoft: 'ECFDF5',
  },
  dark_focus: {
    id: 'dark_focus',
    name: 'Тёмный проектор',
    description: 'Контрастный тёмный фон для затемнённых классов и интерактивных досок',
    isDark: true,
    canvasBg: '#0F172A',
    surfaceBg: '#1E293B',
    borderColor: '#334155',
    titleColor: '#F8FAFC',
    bodyColor: '#E2E8F0',
    mutedColor: '#94A3B8',
    accentColor: '#F59E0B',
    accentSoftBg: '#27241D',
    pptxBg: '0F172A',
    pptxSurface: '1E293B',
    pptxBorder: '334155',
    pptxTitle: 'F8FAFC',
    pptxBody: 'E2E8F0',
    pptxMuted: '94A3B8',
    pptxAccent: 'F59E0B',
    pptxAccentSoft: '292524',
  },
};

export const SLIDE_LAYOUT_LABELS: Record<SlideLayoutType, string> = {
  title: 'Титульный слайд',
  objectives: 'Цели и проблемный вопрос',
  content: 'Учебный материал',
  two_column: 'Две колонки / Сравнение',
  activity_quiz: 'Практикум / Проверка',
};

export function createBlankSlide(index: number): PresentationSlide {
  return {
    id: `slide-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    layout: 'content',
    stageLabel: `Слайд ${index + 1}`,
    title: 'Новый учебный слайд',
    subtitle: 'Ключевая мысль этапа урока',
    bullets: [
      'Первый тезис или определение по теме урока',
      'Второй важный факт или пример для обсуждения',
      'Вопрос классу для проверки понимания',
    ],
    rightColumnTitle: '',
    rightColumnBullets: [],
    callout: 'Вывод: зафиксируйте главное правило или идею в тетради.',
    speakerNotes: 'Поясните тезисы на примерах и задайте уточняющий вопрос классу.',
  };
}

export function reorderSlides(
  slides: PresentationSlide[],
  fromIndex: number,
  toIndex: number
): PresentationSlide[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= slides.length ||
    toIndex >= slides.length ||
    fromIndex === toIndex
  ) {
    return slides;
  }
  const copy = [...slides];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return copy;
}

export function duplicateSlideAt(
  slides: PresentationSlide[],
  index: number
): PresentationSlide[] {
  if (index < 0 || index >= slides.length) return slides;
  const source = slides[index];
  const clone: PresentationSlide = {
    ...source,
    id: `slide-copy-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: `${source.title} (копия)`,
    bullets: [...source.bullets],
    rightColumnBullets: [...source.rightColumnBullets],
    image: source.image ? { ...source.image } : null,
  };
  const copy = [...slides];
  copy.splice(index + 1, 0, clone);
  return copy;
}

export function deleteSlideById(
  slides: PresentationSlide[],
  id: string
): PresentationSlide[] {
  if (slides.length <= 1) return slides;
  return slides.filter((s) => s.id !== id);
}

export function sanitizePptxFilename(subject: string, grade: string, topic: string): string {
  const raw = `Презентация_${subject || 'Урок'}_${grade ? grade + 'кл_' : ''}${topic || 'ФГОС'}`;
  return (
    raw
      .replace(/[\\/:*?"<>|]+/g, '')
      .replace(/\s+/g, '_')
      .slice(0, 72) + '.pptx'
  );
}

export function buildPresentationFromDraft(draft: LessonDraft): LessonPresentation {
  const subject = draft.subject || 'Учебный предмет';
  const grade = draft.parameters.grade ? `${draft.parameters.grade} класс` : 'Урок по ФГОС';
  const topic = draft.parameters.topic || 'Технологическая карта урока';

  const slides: PresentationSlide[] = [];

  const subjectVisual = getDefaultIllustrationForSubject(subject);

  // Slide 1: Title
  slides.push({
    id: 'auto-slide-1',
    layout: 'title',
    stageLabel: `${subject} · ${grade}`,
    title: topic,
    subtitle:
      draft.parameters.superObjective ||
      draft.goals.mainGoal ||
      `${draft.fgosExtras.lessonType || 'Урок открытия нового знания'} · ${draft.parameters.durationMinutes} мин`,
    bullets: [
      draft.parameters.umk ? `УМК: ${draft.parameters.umk}` : `Уровень: ${draft.parameters.level === 'advanced' ? 'Продвинутый' : 'Базовый'}`,
      `Стандарт: ${draft.parameters.fgosLevel}`,
    ],
    rightColumnTitle: '',
    rightColumnBullets: [],
    callout: draft.agent.credo ? `«${draft.agent.credo}»` : '',
    speakerNotes:
      'Приветствие класса, эмоциональный настрой и введение в тему урока. Выведите титульный слайд на экран до звонка.',
    image: {
      src: subjectVisual.src,
      alt: subjectVisual.title,
      caption: subjectVisual.caption,
      position: 'right',
      fit: 'contain',
    },
  });

  // Slide 2: Goals & Problem Question
  slides.push({
    id: 'auto-slide-2',
    layout: 'objectives',
    stageLabel: 'Мотивация и целеполагание',
    title: 'Зачем мы изучаем эту тему сегодня?',
    subtitle: draft.goals.mainGoal || 'Определим ключевой вопрос урока и планируемые результаты.',
    bullets:
      draft.goals.subjectResults.length > 0
        ? draft.goals.subjectResults.slice(0, 4)
        : [
            'Разберём ключевые понятия и закономерности темы',
            'Применим новые знания на практических примерах',
            'Сделаем аргументированный вывод и оценим свой прогресс',
          ],
    rightColumnTitle: '',
    rightColumnBullets: [],
    callout: draft.parameters.superObjective
      ? `Сверхзадача: ${draft.parameters.superObjective}`
      : 'Проблемный вопрос: сформулируйте вместе с классом гипотезу урока.',
    speakerNotes:
      draft.stages[0]?.teacherActivity ||
      'Помогите учащимся самостоятельно сформулировать цель урока на основе проблемной ситуации.',
    image: {
      src: SLIDE_ILLUSTRATION_PRESETS[1].src,
      alt: SLIDE_ILLUSTRATION_PRESETS[1].title,
      caption: SLIDE_ILLUSTRATION_PRESETS[1].caption,
      position: 'right',
      fit: 'contain',
    },
  });

  // Slide 3: Key Terms / Theory (Glossary or Stage 2–3)
  if (draft.materials.glossary.length > 0) {
    slides.push({
      id: 'auto-slide-3',
      layout: 'content',
      stageLabel: 'Опорные понятия темы',
      title: 'Словарь урока: ключевые термины',
      subtitle: 'Понятия, на которые мы опираемся при анализе и решении задач',
      bullets: draft.materials.glossary
        .slice(0, 5)
        .map((g) => `${g.term} — ${g.definition}`),
      rightColumnTitle: '',
      rightColumnBullets: [],
      callout: 'Совет: выделите в тетради ключевые слова, которые помогут при аргументации.',
      speakerNotes: 'Проведите короткую беседу по терминам, свяжите новые понятия с уже изученными.',
    });
  }

  // Slide 4: Main Inquiry / Two-Column Comparison or Stage 3
  const mainStage = draft.stages[2] ?? draft.stages[1];
  if (mainStage) {
    slides.push({
      id: 'auto-slide-4',
      layout: 'two_column',
      stageLabel: `${mainStage.title} (${mainStage.durationMinutes} мин)`,
      title: mainStage.methodUsed || 'Открытие нового знания',
      subtitle: `Форма работы: ${mainStage.workForm}`,
      bullets: [
        `Задача учеников: ${mainStage.studentActivity}`,
        `Формируемые УУД: ${mainStage.uudFormed}`,
      ],
      rightColumnTitle: 'Навигатор учителя и итог этапа',
      rightColumnBullets: [
        mainStage.teacherActivity,
        `Ожидаемый результат: ${mainStage.expectedOutcome}`,
      ],
      callout: draft.materials.groupActivityTitle
        ? `Практика: ${draft.materials.groupActivityTitle}`
        : 'Фиксируйте промежуточные выводы в рабочем листе.',
      speakerNotes: `Этап рассчитан на ${mainStage.durationMinutes} мин. Следите за вовлечением всех групп и регламентом.`,
    });
  }

  // Slide 5: Group / Worksheet Activity
  if (draft.materials.groupActivityTitle || draft.materials.worksheetTasks.length > 0) {
    slides.push({
      id: 'auto-slide-5',
      layout: 'activity_quiz',
      stageLabel: 'Практикум и применение знаний',
      title: draft.materials.groupActivityTitle || 'Работа с заданиями рабочего листа',
      subtitle:
        draft.materials.groupActivityDescription ||
        'Выберите уровень сложности и выполните задания в рабочем листе.',
      bullets:
        draft.materials.worksheetTasks.length > 0
          ? draft.materials.worksheetTasks.slice(0, 3).map((t) => `[${t.level}] ${t.title}: ${t.instruction}`)
          : ['Выполните практическое задание и подготовьте краткий вывод.'],
      rightColumnTitle: '',
      rightColumnBullets: [],
      callout: draft.parameters.inclusiveClass
        ? 'Для инклюзивного маршрута используйте опорную карточку с алгоритмом шагов.'
        : 'Сверьте решение в паре и подготовьте 1–2 аргумента к ответу.',
      speakerNotes:
        draft.materials.worksheetTasks
          .map((t) => `${t.title} — ключ: ${t.answerHint}`)
          .join('\n') || 'Пройдите по рядам, окажите точечную поддержку группам.',
    });
  }

  // Slide 6: Mini-Quiz / Express Check
  if (draft.materials.miniQuiz.length > 0) {
    const q = draft.materials.miniQuiz[0];
    slides.push({
      id: 'auto-slide-6',
      layout: 'activity_quiz',
      stageLabel: 'Первичное закрепление и проверка',
      title: 'Экспресс-проверка понимания',
      subtitle: q.question,
      bullets: q.options.map((opt, idx) => `${String.fromCharCode(1040 + idx)}) ${opt}`),
      rightColumnTitle: '',
      rightColumnBullets: [],
      callout: `Всего вопросов в мини-тесте: ${draft.materials.miniQuiz.length}. Взаимопроверка по эталону за 2 минуты.`,
      speakerNotes: draft.materials.miniQuiz
        .map((item, idx) => `${idx + 1}. ${item.question} -> Ответ: ${item.correctAnswer}`)
        .join('\n'),
    });
  }

  // Slide 7: Reflection & Differentiated Homework
  slides.push({
    id: 'auto-slide-7',
    layout: 'two_column',
    stageLabel: 'Рефлексия и домашнее задание',
    title: `Итоги урока: ${draft.materials.reflection.techniqueName}`,
    subtitle: draft.materials.reflection.format,
    bullets:
      draft.materials.reflection.prompts.length > 0
        ? draft.materials.reflection.prompts
        : [
            'Что нового я открыл(а) сегодня?',
            'Какое задание вызвало наибольший интерес?',
            'Какой вопрос остался для дальнейшего изучения?',
          ],
    rightColumnTitle: 'Домашнее задание по выбору',
    rightColumnBullets: [
      `Базовый уровень: ${draft.materials.homeworkBasic || 'Повторить конспект и ключевые понятия темы.'}`,
      `Творческий уровень: ${draft.materials.homeworkCreative || 'Подготовить мини-проект или схему по теме урока.'}`,
    ],
    callout: 'Спасибо за активную и вдумчивую работу на уроке!',
    speakerNotes:
      draft.materials.reflection.teacherNote ||
      'Соберите карточки рефлексии и прокомментируйте критерии оценки домашнего задания.',
  });

  return {
    theme: draft.presentation?.theme ?? 'academic_amber',
    slides,
  };
}

/**
 * Converts an AdvancedMaterialItem into a student-facing PresentationSlide.
 * CRITICAL: `item.teacherGuide` is strictly teacher-only methodology/keys and MUST
 * NEVER appear on the visible slide (title, subtitle, bullets, rightColumnBullets, callout).
 * It is placed exclusively into `speakerNotes`.
 */
export function buildSlideFromAdvancedMaterial(
  item: AdvancedMaterialItem
): PresentationSlide {
  const firstSection = item.sections[0];
  const secondSection = item.sections[1];
  const primaryBullets = (firstSection?.items ?? [])
    .filter((b) => b.trim().length > 0)
    .slice(0, 5);
  const secondaryBullets = (secondSection?.items ?? [])
    .filter((b) => b.trim().length > 0)
    .slice(0, 4);

  const hasTwoColumns = Boolean(secondSection && secondaryBullets.length > 0);
  const studentCallout =
    firstSection?.heading
      ? `Ориентир работы: ${firstSection.heading}`
      : 'Обсудите решение в паре или группе и подготовьте аргументированный ответ.';

  const catalogLabel =
    ADVANCED_MATERIAL_CATALOG.find((c) => c.type === item.type)?.label ??
    'Дидактический материал';

  return {
    id: `slide-adv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    layout: hasTwoColumns ? 'two_column' : 'content',
    stageLabel: catalogLabel,
    title: item.title || 'Учебное задание',
    subtitle: item.summary || '',
    bullets:
      primaryBullets.length > 0
        ? primaryBullets
        : ['Выполните задание по инструкции и сформулируйте вывод.'],
    rightColumnTitle: hasTwoColumns ? secondSection.heading : '',
    rightColumnBullets: hasTwoColumns ? secondaryBullets : [],
    callout: studentCallout,
    speakerNotes: item.teacherGuide
      ? `Методические указания и ключи для учителя (НЕ для показа ученикам):\n${item.teacherGuide}`
      : 'Прокомментируйте задание классу и организуйте обсуждение результатов.',
  };
}
