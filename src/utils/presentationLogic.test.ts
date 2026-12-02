import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPresentationFromDraft,
  buildSlideFromAdvancedMaterial,
  createBlankSlide,
  deleteSlideById,
  duplicateSlideAt,
  PRESENTATION_THEMES,
  reorderSlides,
  sanitizePptxFilename,
} from './presentationLogic';
import { createDemoLessonDraft } from '../data/catalogs';
import type { AdvancedMaterialItem } from '../types/lesson';

test('buildPresentationFromDraft builds a complete structured deck from demo lesson', () => {
  const demo = createDemoLessonDraft();
  const deck = buildPresentationFromDraft(demo);

  assert.equal(deck.theme, 'academic_amber');
  assert.ok(deck.slides.length >= 6);
  assert.equal(deck.slides[0].layout, 'title');
  assert.equal(deck.slides[0].title, demo.parameters.topic);
  assert.equal(deck.slides[1].layout, 'objectives');
  assert.ok(deck.slides.some((s) => s.layout === 'two_column'));
  assert.ok(deck.slides.some((s) => s.layout === 'activity_quiz'));
});

test('buildSlideFromAdvancedMaterial keeps teacherGuide strictly in speakerNotes and never on visible student slide', () => {
  const secretGuide = 'СЕКРЕТНЫЙ КЛЮЧ ДЛЯ УЧИТЕЛЯ: правильный ответ Б, обратите внимание на ошибку Иванова.';
  const item: AdvancedMaterialItem = {
    id: 'adv-1',
    type: 'case_study',
    title: 'Кейс «Дипломатический узел 1700 года»',
    summary: 'Проблемная ситуация для анализа в группах',
    sections: [
      {
        heading: 'Вводные данные',
        items: ['Армия под Нарвой нуждается в перевооружении', 'Нехватка офицерских кадров'],
      },
      {
        heading: 'Вопросы команде',
        items: ['Какие три шага предпринять в первую очередь?'],
      },
    ],
    teacherGuide: secretGuide,
  };

  const slide = buildSlideFromAdvancedMaterial(item);
  assert.equal(slide.speakerNotes.includes(secretGuide), true);

  const visibleFields = [
    slide.title,
    slide.subtitle,
    slide.callout ?? '',
    slide.stageLabel,
    ...slide.bullets,
    ...(slide.rightColumnBullets ?? []),
  ].join(' ');

  assert.equal(
    visibleFields.includes(secretGuide),
    false,
    'teacherGuide leaked into visible student slide content!'
  );
  assert.equal(
    visibleFields.includes('СЕКРЕТНЫЙ КЛЮЧ'),
    false,
    'teacherGuide fragment leaked into visible student slide!'
  );
  assert.ok(slide.bullets.length >= 2);
});

test('reorderSlides, duplicateSlideAt, and deleteSlideById behave immutably and safely', () => {
  const s1 = { ...createBlankSlide(0), id: 'a', title: 'One' };
  const s2 = { ...createBlankSlide(1), id: 'b', title: 'Two' };
  const s3 = { ...createBlankSlide(2), id: 'c', title: 'Three' };

  const moved = reorderSlides([s1, s2, s3], 0, 2);
  assert.deepEqual(
    moved.map((s) => s.id),
    ['b', 'c', 'a']
  );

  const duped = duplicateSlideAt([s1, s2], 0);
  assert.equal(duped.length, 3);
  assert.equal(duped[1].title, 'One (копия)');
  assert.notEqual(duped[0].id, duped[1].id);

  const deleted = deleteSlideById([s1, s2], 'a');
  assert.deepEqual(
    deleted.map((s) => s.id),
    ['b']
  );

  // Never delete the last remaining slide
  const protectedSingle = deleteSlideById([s2], 'b');
  assert.equal(protectedSingle.length, 1);
});

test('sanitizePptxFilename produces clean .pptx file name and all 4 themes exist', () => {
  const filename = sanitizePptxFilename('История', '8', 'Пётр I: реформы / итоги?');
  assert.ok(filename.endsWith('.pptx'));
  assert.equal(filename.includes(':'), false);
  assert.equal(filename.includes('/'), false);
  assert.equal(Object.keys(PRESENTATION_THEMES).length, 4);
});
