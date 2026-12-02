import test from 'node:test';
import assert from 'node:assert/strict';
import { createBlankSlide } from './presentationLogic';
import {
  applySlideBlockText,
  getDefaultIllustrationForSubject,
  getSlideBlockLabel,
  getSlideBlockText,
  isValidSlideImageSrc,
  SLIDE_ILLUSTRATION_PRESETS,
  updateSlideImage,
} from './slideVisuals';

test('applySlideBlockText updates only the targeted text block immutably', () => {
  const slide = createBlankSlide(0);
  const originalBullets = [...slide.bullets];

  const updatedTitle = applySlideBlockText(slide, { kind: 'title' }, 'Новый заголовок слайда');
  assert.equal(updatedTitle.title, 'Новый заголовок слайда');
  assert.equal(slide.title, 'Новый учебный слайд');
  assert.deepEqual(updatedTitle.bullets, originalBullets);

  const updatedBullet = applySlideBlockText(
    updatedTitle,
    { kind: 'bullet', index: 1 },
    'Изменённый второй тезис'
  );
  assert.equal(updatedBullet.bullets[1], 'Изменённый второй тезис');
  assert.equal(updatedBullet.bullets[0], originalBullets[0]);
  assert.equal(getSlideBlockText(updatedBullet, { kind: 'bullet', index: 1 }), 'Изменённый второй тезис');
  assert.equal(getSlideBlockLabel({ kind: 'bullet', index: 1 }), 'Тезис #2');
});

test('updateSlideImage adds, modifies, and removes slide images safely', () => {
  const slide = createBlankSlide(1);
  assert.equal(slide.image, undefined);

  const withImg = updateSlideImage(slide, {
    src: SLIDE_ILLUSTRATION_PRESETS[1].src,
    alt: 'Фишбоун',
    caption: 'Анализ фактов',
    position: 'left',
    fit: 'contain',
  });
  assert.equal(withImg.image?.position, 'left');
  assert.equal(withImg.image?.caption, 'Анализ фактов');

  const repositioned = updateSlideImage(withImg, { position: 'right', fit: 'cover' });
  assert.equal(repositioned.image?.position, 'right');
  assert.equal(repositioned.image?.fit, 'cover');
  assert.equal(repositioned.image?.alt, 'Фишбоун');

  const cleared = updateSlideImage(repositioned, null);
  assert.equal(cleared.image, null);
});

test('subject illustration matching and image src validation work accurately', () => {
  assert.equal(getDefaultIllustrationForSubject('История').id, 'history_timeline');
  assert.equal(getDefaultIllustrationForSubject('Физика').id, 'science_lab');
  assert.equal(getDefaultIllustrationForSubject('Математика').id, 'math_geometry');
  assert.equal(getDefaultIllustrationForSubject('Литература').id, 'literature_book');
  assert.equal(getDefaultIllustrationForSubject('География').id, 'geography_globe');

  assert.equal(isValidSlideImageSrc('https://example.com/photo.png'), true);
  assert.equal(isValidSlideImageSrc('data:image/png;base64,abc'), true);
  assert.equal(isValidSlideImageSrc('/assets/pic.jpg'), true);
  assert.equal(isValidSlideImageSrc('javascript:alert(1)'), false);
  assert.equal(isValidSlideImageSrc('   '), false);
});
