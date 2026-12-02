import { useEffect, useRef, useState } from 'react';
import {
  AlignLeft,
  AlignRight,
  Check,
  Image as ImageIcon,
  ImagePlus,
  Link2,
  Loader2,
  Maximize2,
  Minimize2,
  MousePointerClick,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  LessonDraft,
  PresentationSlide,
  PresentationThemeId,
  SlideBlockTarget,
  SlideLayoutType,
} from '../types/lesson';
import { PRESENTATION_THEMES, SLIDE_LAYOUT_LABELS } from '../utils/presentationLogic';
import {
  applySlideBlockText,
  getDefaultIllustrationForSubject,
  getSlideBlockLabel,
  getSlideBlockText,
  isValidSlideImageSrc,
  SLIDE_ILLUSTRATION_PRESETS,
  updateSlideImage,
} from '../utils/slideVisuals';
import { refineSlideBlock } from '../services/aiClient';

interface VisualSlideEditorProps {
  draft: LessonDraft;
  slide: PresentationSlide;
  themeId: PresentationThemeId;
  slideNumber: number;
  totalSlides: number;
  onChangeSlide: (nextSlide: PresentationSlide) => void;
}

function isSameTarget(a: SlideBlockTarget | null, b: SlideBlockTarget): boolean {
  if (!a || a.kind !== b.kind) return false;
  if (a.kind === 'bullet' && b.kind === 'bullet') return a.index === b.index;
  if (a.kind === 'rightBullet' && b.kind === 'rightBullet') return a.index === b.index;
  return true;
}

export function VisualSlideEditor({
  draft,
  slide,
  themeId,
  slideNumber,
  totalSlides,
  onChangeSlide,
}: VisualSlideEditorProps) {
  const theme = PRESENTATION_THEMES[themeId] ?? PRESENTATION_THEMES.academic_amber;
  const [selected, setSelected] = useState<SlideBlockTarget | null>(null);
  const [urlInput, setUrlInput] = useState('');
  const [imageError, setImageError] = useState<string | null>(null);
  const [refineLoading, setRefineLoading] = useState<'shorter' | 'clearer' | null>(null);
  const [refineError, setRefineError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Reset block selection when switching slides
  useEffect(() => {
    setSelected(null);
    setImageError(null);
    setRefineError(null);
  }, [slide.id]);

  // Keep URL input synced when image block is selected
  useEffect(() => {
    if (selected?.kind === 'image') {
      const currentSrc = slide.image?.src ?? '';
      setUrlInput(currentSrc.startsWith('http') ? currentSrc : '');
    }
  }, [selected, slide.image?.src]);

  // Escape exits inline block editing
  useEffect(() => {
    if (!selected) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelected(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selected]);

  const hasImage = Boolean(slide.image?.src) && slide.layout !== 'two_column';
  const imageOnLeft = slide.image?.position === 'left';

  const selectBlock = (target: SlideBlockTarget) => {
    setRefineError(null);
    setImageError(null);
    setSelected(target);
  };

  const handleTextChange = (target: SlideBlockTarget, value: string) => {
    onChangeSlide(applySlideBlockText(slide, target, value));
  };

  const handleAddBullet = (column: 'left' | 'right') => {
    if (column === 'left') {
      const nextBullets = [...slide.bullets, 'Новый тезис слайда'];
      onChangeSlide({ ...slide, bullets: nextBullets });
      selectBlock({ kind: 'bullet', index: nextBullets.length - 1 });
    } else {
      const nextBullets = [...slide.rightColumnBullets, 'Новый пункт правой колонки'];
      onChangeSlide({ ...slide, rightColumnBullets: nextBullets });
      selectBlock({ kind: 'rightBullet', index: nextBullets.length - 1 });
    }
  };

  const handleRemoveBullet = (column: 'left' | 'right', index: number) => {
    if (column === 'left') {
      onChangeSlide({
        ...slide,
        bullets: slide.bullets.filter((_, i) => i !== index),
      });
    } else {
      onChangeSlide({
        ...slide,
        rightColumnBullets: slide.rightColumnBullets.filter((_, i) => i !== index),
      });
    }
    setSelected(null);
  };

  const handleAddOrOpenImage = () => {
    if (slide.layout === 'two_column') {
      const preset = getDefaultIllustrationForSubject(draft.subject);
      onChangeSlide(
        updateSlideImage(
          { ...slide, layout: 'content' },
          {
            src: preset.src,
            alt: preset.title,
            caption: preset.caption,
            position: 'right',
            fit: 'contain',
          }
        )
      );
      selectBlock({ kind: 'image' });
      return;
    }

    if (!slide.image?.src) {
      const preset = getDefaultIllustrationForSubject(draft.subject);
      onChangeSlide(
        updateSlideImage(slide, {
          src: preset.src,
          alt: preset.title,
          caption: preset.caption,
          position: 'right',
          fit: 'contain',
        })
      );
    }
    selectBlock({ kind: 'image' });
  };

  const handleFileUpload = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setImageError('Выберите файл изображения (PNG, JPG, WebP или SVG).');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setImageError('Размер изображения не должен превышать 4 МБ.');
      return;
    }
    setImageError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChangeSlide(
          updateSlideImage(slide, {
            src: reader.result,
            alt: file.name.replace(/\.[^.]+$/, ''),
            caption: slide.image?.caption || file.name.replace(/\.[^.]+$/, ''),
          })
        );
      }
    };
    reader.readAsDataURL(file);
  };

  const handleApplyImageUrl = () => {
    const trimmed = urlInput.trim();
    if (!isValidSlideImageSrc(trimmed)) {
      setImageError('Укажите корректную ссылку, начинающуюся с https:// или http://');
      return;
    }
    setImageError(null);
    onChangeSlide(
      updateSlideImage(slide, {
        src: trimmed,
        alt: slide.image?.alt || slide.title || 'Иллюстрация к слайду',
      })
    );
  };

  const handleRefineSelectedBlock = async (mode: 'shorter' | 'clearer') => {
    if (!selected || selected.kind === 'image') return;
    const currentText = getSlideBlockText(slide, selected);
    if (!currentText.trim()) return;
    setRefineLoading(mode);
    setRefineError(null);
    try {
      const res = await refineSlideBlock({
        draft,
        slideTitle: slide.title,
        blockLabel: getSlideBlockLabel(selected),
        currentText,
        mode,
      });
      onChangeSlide(applySlideBlockText(slide, selected, res.text));
    } catch (err) {
      setRefineError(
        err instanceof Error ? err.message : 'Не удалось улучшить выбранный блок.'
      );
    } finally {
      setRefineLoading(null);
    }
  };

  const isTextSelected = Boolean(selected && selected.kind !== 'image');

  const editableHoverClass =
    'rounded-md transition-all cursor-text hover:outline hover:outline-1 hover:outline-dashed hover:outline-amber-400/80';

  const renderInlineTextBlock = (opts: {
    target: SlideBlockTarget;
    value: string;
    placeholder: string;
    multiline?: boolean;
    className: string;
    style?: React.CSSProperties;
    testId: string;
  }) => {
    const isEditing = isSameTarget(selected, opts.target);
    if (isEditing) {
      if (opts.multiline) {
        return (
          <textarea
            data-testid={`inline-input-${opts.testId}`}
            aria-label={getSlideBlockLabel(opts.target)}
            autoFocus
            rows={Math.max(2, Math.min(4, Math.ceil((opts.value.length || 30) / 48)))}
            value={opts.value}
            placeholder={opts.placeholder}
            onChange={(e) => handleTextChange(opts.target, e.target.value)}
            onClick={(e) => e.stopPropagation()}
            className={`w-full resize-none rounded-lg px-2 py-1 ring-2 ring-amber-400 focus:outline-none ${opts.className}`}
            style={{
              ...opts.style,
              backgroundColor: theme.isDark ? 'rgba(15,23,42,0.85)' : 'rgba(255,255,255,0.92)',
            }}
          />
        );
      }
      return (
        <input
          type="text"
          data-testid={`inline-input-${opts.testId}`}
          aria-label={getSlideBlockLabel(opts.target)}
          autoFocus
          value={opts.value}
          placeholder={opts.placeholder}
          onChange={(e) => handleTextChange(opts.target, e.target.value)}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              setSelected(null);
            }
          }}
          className={`w-full rounded-lg px-2 py-0.5 ring-2 ring-amber-400 focus:outline-none ${opts.className}`}
          style={{
            ...opts.style,
            backgroundColor: theme.isDark ? 'rgba(15,23,42,0.85)' : 'rgba(255,255,255,0.92)',
          }}
        />
      );
    }

    return (
      <div
        role="button"
        tabIndex={0}
        data-editable-block={opts.testId}
        title="Кликните, чтобы отредактировать этот блок"
        onClick={(e) => {
          e.stopPropagation();
          selectBlock(opts.target);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            selectBlock(opts.target);
          }
        }}
        className={`${editableHoverClass} px-1 -mx-1 ${opts.className}`}
        style={opts.style}
      >
        {opts.value ? (
          opts.value
        ) : (
          <span className="opacity-45 italic">{opts.placeholder}</span>
        )}
      </div>
    );
  };

  const renderInteractiveImageBlock = () => {
    if (!slide.image?.src) return null;
    const isImageSelected = selected?.kind === 'image';
    return (
      <figure
        role="button"
        tabIndex={0}
        data-editable-block="image"
        aria-label="Редактировать изображение слайда"
        title="Кликните, чтобы заменить или настроить изображение"
        onClick={(e) => {
          e.stopPropagation();
          selectBlock({ kind: 'image' });
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            selectBlock({ kind: 'image' });
          }
        }}
        className={`group relative flex flex-col justify-center w-full h-full min-h-0 overflow-hidden rounded-xl border p-2 cursor-pointer transition-all ${
          isImageSelected
            ? 'ring-2 ring-amber-400 border-amber-400 shadow-md'
            : 'hover:ring-2 hover:ring-amber-400/70'
        }`}
        style={{
          backgroundColor: theme.surfaceBg,
          borderColor: isImageSelected ? '#F59E0B' : theme.borderColor,
        }}
      >
        <div className="flex-1 min-h-0 flex items-center justify-center overflow-hidden rounded-lg relative">
          <img
            src={slide.image.src}
            alt={slide.image.alt || slide.title}
            className={`w-full h-full rounded-lg ${
              slide.image.fit === 'cover' ? 'object-cover' : 'object-contain'
            }`}
          />
          <div
            className={`absolute top-2 right-2 px-2 py-1 rounded-md text-[10px] font-bold bg-slate-900/80 text-white inline-flex items-center gap-1 transition-opacity ${
              isImageSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
            }`}
          >
            <ImageIcon className="w-3 h-3 text-amber-400" />
            Изменить фото
          </div>
        </div>
        {slide.image.caption && (
          <figcaption
            className="text-center truncate mt-1.5 text-[10px] shrink-0"
            style={{ color: theme.mutedColor }}
          >
            {slide.image.caption}
          </figcaption>
        )}
      </figure>
    );
  };

  return (
    <div className="space-y-3" data-testid="visual-slide-editor">
      {/* Contextual Visual Editor Bar */}
      <div className="bg-white rounded-xl border border-slate-200/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shadow-[0_1px_6px_rgba(15,23,42,0.03)]">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          {selected ? (
            <span
              data-testid="selected-block-indicator"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200/80 px-2.5 py-1 rounded-lg"
            >
              <MousePointerClick className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              {getSlideBlockLabel(selected)}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
              <MousePointerClick className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              Кликните на любой текст или изображение прямо на слайде
            </span>
          )}

          {isTextSelected && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={refineLoading !== null}
                onClick={() => handleRefineSelectedBlock('shorter')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:border-amber-300 bg-white text-[11px] font-semibold text-slate-700 disabled:opacity-50 cursor-pointer"
                title="Улучшить с AI только выбранный блок без перегенерации остального слайда"
              >
                {refineLoading === 'shorter' ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Sparkles className="w-3 h-3 text-amber-600" />
                )}
                Короче (AI)
              </button>
              <button
                type="button"
                disabled={refineLoading !== null}
                onClick={() => handleRefineSelectedBlock('clearer')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:border-amber-300 bg-white text-[11px] font-semibold text-slate-700 disabled:opacity-50 cursor-pointer"
                title="Сделать выбранный блок понятнее для учеников"
              >
                {refineLoading === 'clearer' ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Sparkles className="w-3 h-3 text-amber-600" />
                )}
                Яснее (AI)
              </button>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold cursor-pointer"
              >
                <Check className="w-3 h-3" />
                Готово
              </button>
            </div>
          )}
        </div>

        {/* Right Controls: Layout + Add/Edit Image */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleAddOrOpenImage}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
              selected?.kind === 'image'
                ? 'border-amber-400 bg-amber-50 text-amber-900'
                : 'border-slate-200 bg-white hover:border-amber-300 text-slate-700'
            }`}
          >
            <ImagePlus className="w-3.5 h-3.5 text-amber-600" />
            {slide.image?.src ? 'Изображение' : '+ Изображение'}
          </button>

          <label htmlFor="slide-layout-select" className="sr-only">
            Макет слайда
          </label>
          <select
            id="slide-layout-select"
            value={slide.layout}
            onChange={(e) =>
              onChangeSlide({ ...slide, layout: e.target.value as SlideLayoutType })
            }
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-amber-400 focus:outline-none cursor-pointer"
          >
            {(Object.keys(SLIDE_LAYOUT_LABELS) as SlideLayoutType[]).map((key) => (
              <option key={key} value={key}>
                {SLIDE_LAYOUT_LABELS[key]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {refineError && (
        <div role="alert" className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2 text-xs text-rose-800">
          {refineError}
        </div>
      )}

      {/* Interactive Direct-Manipulation 16:9 Slide Canvas */}
      <div
        data-testid="slide-canvas"
        data-theme={themeId}
        onClick={() => setSelected(null)}
        className="relative w-full aspect-[16/9] rounded-xl overflow-hidden flex flex-col justify-between border shadow-[0_4px_20px_rgba(15,23,42,0.06)]"
        style={{
          backgroundColor: theme.canvasBg,
          borderColor: theme.borderColor,
        }}
      >
        {/* Top Accent Strip */}
        <div className="h-1.5 w-full shrink-0" style={{ backgroundColor: theme.accentColor }} />

        {/* Slide Body */}
        <div className="flex-1 flex flex-col justify-between overflow-hidden min-h-0 px-6 sm:px-8 py-4 sm:py-5 gap-3">
          {slide.layout === 'title' ? (
            <div
              className={`flex-1 min-h-0 ${
                hasImage
                  ? 'grid grid-cols-12 gap-5 items-center'
                  : 'flex flex-col justify-center gap-3'
              }`}
            >
              {hasImage && imageOnLeft && (
                <div className="col-span-5 h-full max-h-[85%] flex">
                  {renderInteractiveImageBlock()}
                </div>
              )}

              <div
                className={`${
                  hasImage ? 'col-span-7' : 'w-full'
                } flex flex-col justify-center gap-2.5 min-w-0`}
              >
                {renderInlineTextBlock({
                  target: { kind: 'stageLabel' },
                  value: slide.stageLabel,
                  placeholder: `${draft.subject || 'Предмет'} · ${draft.parameters.grade ? `${draft.parameters.grade} класс` : 'Урок'}`,
                  className: 'font-bold tracking-wide text-[11px] sm:text-xs',
                  style: { color: theme.accentColor },
                  testId: 'stageLabel',
                })}

                {renderInlineTextBlock({
                  target: { kind: 'title' },
                  value: slide.title,
                  placeholder: 'Нажмите, чтобы ввести заголовок презентации',
                  multiline: true,
                  className: `font-extrabold leading-tight ${
                    hasImage
                      ? 'text-lg sm:text-xl md:text-[22px]'
                      : 'text-xl sm:text-2xl md:text-[26px]'
                  }`,
                  style: { color: theme.titleColor },
                  testId: 'title',
                })}

                {renderInlineTextBlock({
                  target: { kind: 'subtitle' },
                  value: slide.subtitle,
                  placeholder: 'Добавить подзаголовок урока...',
                  multiline: true,
                  className: 'leading-relaxed text-xs sm:text-sm',
                  style: { color: theme.bodyColor },
                  testId: 'subtitle',
                })}

                <div
                  className="rounded-xl border italic px-3.5 py-2 text-xs mt-0.5"
                  style={{
                    backgroundColor: theme.accentSoftBg,
                    borderColor: theme.borderColor,
                    color: theme.titleColor,
                  }}
                >
                  {renderInlineTextBlock({
                    target: { kind: 'callout' },
                    value: slide.callout,
                    placeholder: 'Добавить эпиграф или педагогическое кредо...',
                    className: 'italic text-xs',
                    style: { color: theme.titleColor },
                    testId: 'callout',
                  })}
                </div>

                {slide.bullets.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {slide.bullets.map((b, idx) => (
                      <div key={`tb-${idx}`} className="inline-flex items-center gap-1 text-[11px]">
                        {idx > 0 && (
                          <span aria-hidden="true" style={{ color: theme.mutedColor }}>
                            ·
                          </span>
                        )}
                        {renderInlineTextBlock({
                          target: { kind: 'bullet', index: idx },
                          value: b,
                          placeholder: 'Метаданные',
                          className: 'text-[11px]',
                          style: { color: theme.mutedColor },
                          testId: `bullet-${idx}`,
                        })}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {hasImage && !imageOnLeft && (
                <div className="col-span-5 h-full max-h-[85%] flex">
                  {renderInteractiveImageBlock()}
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Header */}
              <div className="space-y-0.5 shrink-0">
                {renderInlineTextBlock({
                  target: { kind: 'stageLabel' },
                  value: slide.stageLabel,
                  placeholder: 'Подпись этапа урока...',
                  className: 'font-semibold text-[11px]',
                  style: { color: theme.accentColor },
                  testId: 'stageLabel',
                })}

                {renderInlineTextBlock({
                  target: { kind: 'title' },
                  value: slide.title,
                  placeholder: 'Заголовок слайда...',
                  className: 'font-extrabold leading-snug text-lg sm:text-xl',
                  style: { color: theme.titleColor },
                  testId: 'title',
                })}

                {renderInlineTextBlock({
                  target: { kind: 'subtitle' },
                  value: slide.subtitle,
                  placeholder: 'Добавить подзаголовок или инструкцию...',
                  className: 'leading-snug text-xs',
                  style: { color: theme.mutedColor },
                  testId: 'subtitle',
                })}
              </div>

              {/* Body Area */}
              {slide.layout === 'two_column' ? (
                <div className="flex-1 grid grid-cols-2 gap-3 sm:gap-4 min-h-0">
                  {/* Left Column */}
                  <div
                    className="rounded-xl border overflow-y-auto thin-scrollbar p-3.5 flex flex-col justify-between gap-2"
                    style={{
                      backgroundColor: theme.surfaceBg,
                      borderColor: theme.borderColor,
                    }}
                  >
                    <ul
                      className="space-y-1.5 text-[11px] sm:text-xs leading-snug"
                      style={{ color: theme.bodyColor }}
                    >
                      {slide.bullets.map((item, idx) => (
                        <li key={`vl-${idx}`} className="group flex items-start gap-2">
                          <span
                            className="mt-1.5 w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: theme.accentColor }}
                          />
                          <div className="flex-1 min-w-0">
                            {renderInlineTextBlock({
                              target: { kind: 'bullet', index: idx },
                              value: item,
                              placeholder: 'Введите тезис...',
                              multiline: true,
                              className: 'text-[11px] sm:text-xs leading-snug',
                              style: { color: theme.bodyColor },
                              testId: `bullet-${idx}`,
                            })}
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveBullet('left', idx);
                            }}
                            aria-label={`Удалить тезис ${idx + 1}`}
                            className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 text-slate-400 hover:text-rose-500 transition-opacity cursor-pointer shrink-0"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleAddBullet('left');
                      }}
                      className="self-start inline-flex items-center gap-1 text-[11px] font-semibold opacity-65 hover:opacity-100 cursor-pointer"
                      style={{ color: theme.accentColor }}
                    >
                      <Plus className="w-3 h-3" />
                      Добавить тезис
                    </button>
                  </div>

                  {/* Right Column */}
                  <div
                    className="rounded-xl border overflow-y-auto thin-scrollbar p-3.5 flex flex-col justify-between gap-2"
                    style={{
                      backgroundColor: theme.surfaceBg,
                      borderColor: theme.borderColor,
                    }}
                  >
                    <div className="space-y-1.5">
                      {renderInlineTextBlock({
                        target: { kind: 'rightColumnTitle' },
                        value: slide.rightColumnTitle,
                        placeholder: 'Заголовок правой колонки...',
                        className: 'font-bold text-xs',
                        style: { color: theme.accentColor },
                        testId: 'rightColumnTitle',
                      })}
                      <ul
                        className="space-y-1.5 text-[11px] sm:text-xs leading-snug"
                        style={{ color: theme.bodyColor }}
                      >
                        {slide.rightColumnBullets.map((item, idx) => (
                          <li key={`vr-${idx}`} className="group flex items-start gap-2">
                            <span
                              className="mt-1.5 w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: theme.accentColor }}
                            />
                            <div className="flex-1 min-w-0">
                              {renderInlineTextBlock({
                                target: { kind: 'rightBullet', index: idx },
                                value: item,
                                placeholder: 'Введите пункт...',
                                multiline: true,
                                className: 'text-[11px] sm:text-xs leading-snug',
                                style: { color: theme.bodyColor },
                                testId: `rightBullet-${idx}`,
                              })}
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRemoveBullet('right', idx);
                              }}
                              aria-label={`Удалить пункт правой колонки ${idx + 1}`}
                              className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 text-slate-400 hover:text-rose-500 transition-opacity cursor-pointer shrink-0"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleAddBullet('right');
                      }}
                      className="self-start inline-flex items-center gap-1 text-[11px] font-semibold opacity-65 hover:opacity-100 cursor-pointer"
                      style={{ color: theme.accentColor }}
                    >
                      <Plus className="w-3 h-3" />
                      Добавить пункт
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  className={`flex-1 min-h-0 ${
                    hasImage ? 'grid grid-cols-12 gap-3.5' : 'flex flex-col'
                  }`}
                >
                  {hasImage && imageOnLeft && (
                    <div className="col-span-5 h-full min-h-0 flex">
                      {renderInteractiveImageBlock()}
                    </div>
                  )}

                  <div
                    className={`${
                      hasImage ? 'col-span-7' : 'flex-1'
                    } rounded-xl border overflow-y-auto thin-scrollbar p-3.5 sm:p-4 flex flex-col justify-between gap-2 min-h-0`}
                    style={{
                      backgroundColor: theme.surfaceBg,
                      borderColor: theme.borderColor,
                    }}
                  >
                    <ul
                      className="space-y-2 text-xs sm:text-[13px] leading-snug"
                      style={{ color: theme.bodyColor }}
                    >
                      {slide.bullets.map((item, idx) => (
                        <li key={`vb-${idx}`} className="group flex items-start gap-2">
                          {slide.layout === 'activity_quiz' ? (
                            <span
                              className="font-mono font-bold tabular-nums shrink-0 mt-0.5"
                              style={{ color: theme.accentColor }}
                            >
                              {idx + 1}.
                            </span>
                          ) : (
                            <span
                              className="mt-1.5 w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: theme.accentColor }}
                            />
                          )}
                          <div className="flex-1 min-w-0">
                            {renderInlineTextBlock({
                              target: { kind: 'bullet', index: idx },
                              value: item,
                              placeholder: 'Введите тезис слайда...',
                              multiline: true,
                              className: 'text-xs sm:text-[13px] leading-snug',
                              style: { color: theme.bodyColor },
                              testId: `bullet-${idx}`,
                            })}
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveBullet('left', idx);
                            }}
                            aria-label={`Удалить тезис ${idx + 1}`}
                            className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 text-slate-400 hover:text-rose-500 transition-opacity cursor-pointer shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleAddBullet('left');
                      }}
                      className="self-start inline-flex items-center gap-1 text-[11px] font-semibold opacity-70 hover:opacity-100 cursor-pointer"
                      style={{ color: theme.accentColor }}
                    >
                      <Plus className="w-3 h-3" />
                      Добавить тезис
                    </button>
                  </div>

                  {hasImage && !imageOnLeft && (
                    <div className="col-span-5 h-full min-h-0 flex">
                      {renderInteractiveImageBlock()}
                    </div>
                  )}
                </div>
              )}

              {/* Bottom Accent Callout */}
              <div
                className="rounded-xl border font-medium shrink-0 px-3.5 py-1.5 text-[11px] sm:text-xs"
                style={{
                  backgroundColor: theme.accentSoftBg,
                  borderColor: theme.accentColor,
                  color: theme.titleColor,
                }}
              >
                {renderInlineTextBlock({
                  target: { kind: 'callout' },
                  value: slide.callout,
                  placeholder: 'Добавить акцентный вывод или вопрос классу...',
                  className: 'font-medium text-[11px] sm:text-xs',
                  style: { color: theme.titleColor },
                  testId: 'callout',
                })}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div
          className="shrink-0 flex items-center justify-between border-t px-6 sm:px-8 py-2 text-[10px]"
          style={{
            borderColor: theme.borderColor,
            color: theme.mutedColor,
          }}
        >
          <span className="truncate">
            {draft.subject || 'Техкарта AI'}
            {draft.parameters.grade ? ` · ${draft.parameters.grade} класс` : ''}
          </span>
          <span className="font-mono font-semibold tabular-nums shrink-0">
            {slideNumber} / {totalSlides}
          </span>
        </div>
      </div>

      {/* Contextual Image Editor Panel (opens when user clicks the slide image or "+ Изображение") */}
      {selected?.kind === 'image' && slide.image && (
        <section
          data-testid="image-editor-panel"
          aria-label="Настройка изображения слайда"
          className="bg-white rounded-2xl border border-amber-300 shadow-[0_4px_18px_rgba(245,158,11,0.08)] p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-amber-600" />
              <h4 className="text-sm font-bold text-slate-900">
                Редактирование изображения на слайде #{slideNumber}
              </h4>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onChangeSlide(updateSlideImage(slide, null));
                  setSelected(null);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Удалить фото
              </button>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Закрыть панель изображения"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {imageError && (
            <div role="alert" className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-800">
              {imageError}
            </div>
          )}

          {/* Upload, URL & Layout Controls */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-slate-600">
                Загрузить своё изображение или вставить ссылку
              </span>
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleFileUpload(e.target.files?.[0])}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Загрузить файл
                </button>
                <div className="flex-1 flex items-center gap-1.5">
                  <input
                    type="url"
                    aria-label="Ссылка на изображение (URL)"
                    placeholder="https://example.com/image.jpg"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-amber-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleApplyImageUrl}
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-slate-200 hover:border-amber-400 text-xs font-semibold text-slate-700 cursor-pointer shrink-0"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    Ок
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <label htmlFor="slide-image-caption" className="block text-xs font-semibold text-slate-600">
                Подпись под изображением и расположение
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  id="slide-image-caption"
                  type="text"
                  value={slide.image.caption ?? ''}
                  onChange={(e) =>
                    onChangeSlide(updateSlideImage(slide, { caption: e.target.value }))
                  }
                  placeholder="Краткая подпись к иллюстрации..."
                  className="flex-1 min-w-[160px] rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-amber-400 focus:outline-none"
                />
                <div className="inline-flex rounded-xl border border-slate-200 p-0.5 bg-slate-50">
                  <button
                    type="button"
                    aria-pressed={slide.image.position === 'left'}
                    onClick={() => onChangeSlide(updateSlideImage(slide, { position: 'left' }))}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                      slide.image.position === 'left'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                    title="Изображение слева"
                  >
                    <AlignLeft className="w-3.5 h-3.5" />
                    Слева
                  </button>
                  <button
                    type="button"
                    aria-pressed={slide.image.position === 'right'}
                    onClick={() => onChangeSlide(updateSlideImage(slide, { position: 'right' }))}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                      slide.image.position === 'right'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                    title="Изображение справа"
                  >
                    <AlignRight className="w-3.5 h-3.5" />
                    Справа
                  </button>
                </div>

                <div className="inline-flex rounded-xl border border-slate-200 p-0.5 bg-slate-50">
                  <button
                    type="button"
                    aria-pressed={slide.image.fit === 'contain'}
                    onClick={() => onChangeSlide(updateSlideImage(slide, { fit: 'contain' }))}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                      slide.image.fit === 'contain'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                    title="Вместить целиком"
                  >
                    <Minimize2 className="w-3 h-3" />
                    Целиком
                  </button>
                  <button
                    type="button"
                    aria-pressed={slide.image.fit === 'cover'}
                    onClick={() => onChangeSlide(updateSlideImage(slide, { fit: 'cover' }))}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                      slide.image.fit === 'cover'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                    title="Заполнить рамку"
                  >
                    <Maximize2 className="w-3 h-3" />
                    Заполнить
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Built-in Educational Visuals Gallery */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <span className="block text-xs font-semibold text-slate-600">
              Или выберите готовую учебную схему / иллюстрацию:
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {SLIDE_ILLUSTRATION_PRESETS.map((preset) => {
                const active = slide.image?.src === preset.src;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-preset-id={preset.id}
                    onClick={() =>
                      onChangeSlide(
                        updateSlideImage(slide, {
                          src: preset.src,
                          alt: preset.title,
                          caption: preset.caption,
                        })
                      )
                    }
                    className={`rounded-xl border p-1.5 text-left transition-all cursor-pointer ${
                      active
                        ? 'border-amber-400 bg-amber-50/70 ring-1 ring-amber-400'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <img
                      src={preset.src}
                      alt={preset.title}
                      className="w-full aspect-[4/3] object-contain rounded-lg bg-slate-50"
                    />
                    <p className="text-[11px] font-semibold text-slate-800 mt-1.5 line-clamp-1">
                      {preset.title}
                    </p>
                    <p className="text-[10px] text-slate-500 line-clamp-1">{preset.category}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
