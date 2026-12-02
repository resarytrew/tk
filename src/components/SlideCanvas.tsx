import type { PresentationSlide, PresentationThemeId } from '../types/lesson';
import { PRESENTATION_THEMES } from '../utils/presentationLogic';

interface SlideCanvasProps {
  slide: PresentationSlide;
  themeId: PresentationThemeId;
  slideNumber: number;
  totalSlides: number;
  subject: string;
  grade: string;
  fullscreen?: boolean;
}

export function SlideCanvas({
  slide,
  themeId,
  slideNumber,
  totalSlides,
  subject,
  grade,
  fullscreen = false,
}: SlideCanvasProps) {
  const theme = PRESENTATION_THEMES[themeId] ?? PRESENTATION_THEMES.academic_amber;
  const hasImage = Boolean(slide.image?.src);
  const imageOnLeft = slide.image?.position === 'left';

  const renderSlideImage = () => {
    if (!slide.image?.src) return null;
    return (
      <figure
        className={`flex flex-col justify-center min-h-0 overflow-hidden rounded-xl border ${
          fullscreen ? 'p-3' : 'p-2'
        }`}
        style={{
          backgroundColor: theme.surfaceBg,
          borderColor: theme.borderColor,
        }}
      >
        <div className="flex-1 min-h-0 flex items-center justify-center overflow-hidden rounded-lg">
          <img
            src={slide.image.src}
            alt={slide.image.alt || slide.title}
            className={`w-full h-full rounded-lg ${
              slide.image.fit === 'cover' ? 'object-cover' : 'object-contain'
            }`}
          />
        </div>
        {slide.image.caption && (
          <figcaption
            className={`text-center truncate mt-1.5 shrink-0 ${
              fullscreen ? 'text-xs' : 'text-[10px]'
            }`}
            style={{ color: theme.mutedColor }}
          >
            {slide.image.caption}
          </figcaption>
        )}
      </figure>
    );
  };

  return (
    <div
      data-testid="slide-canvas"
      data-theme={themeId}
      className={`relative w-full aspect-[16/9] rounded-xl overflow-hidden flex flex-col justify-between select-none ${
        fullscreen ? 'shadow-2xl max-w-6xl mx-auto' : 'border shadow-[0_4px_20px_rgba(15,23,42,0.06)]'
      }`}
      style={{
        backgroundColor: theme.canvasBg,
        borderColor: theme.borderColor,
      }}
    >
      {/* Top Theme Accent Strip */}
      <div className="h-1.5 w-full shrink-0" style={{ backgroundColor: theme.accentColor }} />

      {/* Main Slide Body */}
      <div
        className={`flex-1 flex flex-col justify-between overflow-hidden min-h-0 ${
          fullscreen ? 'px-12 py-8 gap-6' : 'px-6 sm:px-8 py-5 gap-3.5'
        }`}
      >
        {slide.layout === 'title' ? (
          <div
            className={`flex-1 min-h-0 ${
              hasImage
                ? 'grid grid-cols-12 gap-5 items-center'
                : 'flex flex-col justify-center gap-3 sm:gap-4'
            }`}
          >
            {hasImage && imageOnLeft && (
              <div className="col-span-5 h-full max-h-[82%] flex">{renderSlideImage()}</div>
            )}

            <div
              className={`${
                hasImage ? 'col-span-7' : 'w-full'
              } flex flex-col justify-center gap-3 sm:gap-3.5 min-w-0`}
            >
              <p
                className={`font-bold tracking-wide ${
                  fullscreen ? 'text-base' : 'text-[11px] sm:text-xs'
                }`}
                style={{ color: theme.accentColor }}
              >
                {slide.stageLabel || `${subject || 'Урок'}${grade ? ` · ${grade} класс` : ''}`}
              </p>
              <h3
                className={`font-extrabold leading-tight ${
                  fullscreen
                    ? hasImage
                      ? 'text-3xl md:text-4xl'
                      : 'text-4xl md:text-5xl'
                    : hasImage
                    ? 'text-lg sm:text-xl md:text-2xl'
                    : 'text-xl sm:text-2xl md:text-[26px]'
                }`}
                style={{ color: theme.titleColor }}
              >
                {slide.title || 'Заголовок презентации'}
              </h3>
              {slide.subtitle && (
                <p
                  className={`leading-relaxed max-w-3xl ${
                    fullscreen ? 'text-lg' : 'text-xs sm:text-sm'
                  }`}
                  style={{ color: theme.bodyColor }}
                >
                  {slide.subtitle}
                </p>
              )}
              {slide.callout && (
                <div
                  className={`rounded-xl border italic mt-1 ${
                    fullscreen ? 'px-5 py-3.5 text-sm' : 'px-4 py-2 text-xs'
                  }`}
                  style={{
                    backgroundColor: theme.accentSoftBg,
                    borderColor: theme.borderColor,
                    color: theme.titleColor,
                  }}
                >
                  {slide.callout}
                </div>
              )}
              {slide.bullets.length > 0 && (
                <p
                  className={`pt-0.5 ${fullscreen ? 'text-sm' : 'text-[11px]'}`}
                  style={{ color: theme.mutedColor }}
                >
                  {slide.bullets.filter(Boolean).join('  ·  ')}
                </p>
              )}
            </div>

            {hasImage && !imageOnLeft && (
              <div className="col-span-5 h-full max-h-[82%] flex">{renderSlideImage()}</div>
            )}
          </div>
        ) : (
          <>
            {/* Content Slide Header */}
            <div className="space-y-1 shrink-0">
              <p
                className={`font-semibold ${fullscreen ? 'text-sm' : 'text-[11px]'}`}
                style={{ color: theme.accentColor }}
              >
                {slide.stageLabel}
              </p>
              <h3
                className={`font-extrabold leading-snug ${
                  fullscreen ? 'text-3xl md:text-4xl' : 'text-lg sm:text-xl'
                }`}
                style={{ color: theme.titleColor }}
              >
                {slide.title || 'Без заголовка'}
              </h3>
              {slide.subtitle && (
                <p
                  className={`leading-snug ${fullscreen ? 'text-base' : 'text-xs'}`}
                  style={{ color: theme.mutedColor }}
                >
                  {slide.subtitle}
                </p>
              )}
            </div>

            {/* Content Area */}
            {slide.layout === 'two_column' ? (
              <div className="flex-1 grid grid-cols-2 gap-3 sm:gap-4 min-h-0">
                <div
                  className={`rounded-xl border overflow-hidden ${
                    fullscreen ? 'p-5' : 'p-3.5'
                  }`}
                  style={{
                    backgroundColor: theme.surfaceBg,
                    borderColor: theme.borderColor,
                  }}
                >
                  <ul
                    className={`space-y-1.5 sm:space-y-2 list-disc pl-4 leading-snug ${
                      fullscreen ? 'text-base' : 'text-[11px] sm:text-xs'
                    }`}
                    style={{ color: theme.bodyColor }}
                  >
                    {slide.bullets.filter(Boolean).map((item, idx) => (
                      <li key={`l-${idx}`}>{item}</li>
                    ))}
                  </ul>
                </div>

                <div
                  className={`rounded-xl border overflow-hidden space-y-1.5 ${
                    fullscreen ? 'p-5' : 'p-3.5'
                  }`}
                  style={{
                    backgroundColor: theme.surfaceBg,
                    borderColor: theme.borderColor,
                  }}
                >
                  {slide.rightColumnTitle && (
                    <h4
                      className={`font-bold ${fullscreen ? 'text-lg' : 'text-xs'}`}
                      style={{ color: theme.accentColor }}
                    >
                      {slide.rightColumnTitle}
                    </h4>
                  )}
                  <ul
                    className={`space-y-1.5 sm:space-y-2 list-disc pl-4 leading-snug ${
                      fullscreen ? 'text-base' : 'text-[11px] sm:text-xs'
                    }`}
                    style={{ color: theme.bodyColor }}
                  >
                    {slide.rightColumnBullets.filter(Boolean).map((item, idx) => (
                      <li key={`r-${idx}`}>{item}</li>
                    ))}
                  </ul>
                </div>
              </div>
            ) : (
              <div
                className={`flex-1 min-h-0 ${
                  hasImage ? 'grid grid-cols-12 gap-3.5' : 'flex flex-col'
                }`}
              >
                {hasImage && imageOnLeft && (
                  <div className="col-span-5 h-full min-h-0 flex">{renderSlideImage()}</div>
                )}

                <div
                  className={`${
                    hasImage ? 'col-span-7' : 'flex-1'
                  } rounded-xl border overflow-hidden flex flex-col justify-center min-h-0 ${
                    fullscreen ? 'p-6' : 'p-4'
                  }`}
                  style={{
                    backgroundColor: theme.surfaceBg,
                    borderColor: theme.borderColor,
                  }}
                >
                  <ul
                    className={`space-y-2 sm:space-y-2.5 leading-snug ${
                      slide.layout === 'activity_quiz'
                        ? 'list-none pl-0'
                        : 'list-disc pl-5'
                    } ${fullscreen ? 'text-lg' : 'text-xs sm:text-[13px]'}`}
                    style={{ color: theme.bodyColor }}
                  >
                    {slide.bullets.filter(Boolean).map((item, idx) => (
                      <li
                        key={`b-${idx}`}
                        className={
                          slide.layout === 'activity_quiz'
                            ? 'flex items-start gap-2.5'
                            : undefined
                        }
                      >
                        {slide.layout === 'activity_quiz' && (
                          <span
                            className="font-mono font-bold tabular-nums shrink-0"
                            style={{ color: theme.accentColor }}
                          >
                            {idx + 1}.
                          </span>
                        )}
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {hasImage && !imageOnLeft && (
                  <div className="col-span-5 h-full min-h-0 flex">{renderSlideImage()}</div>
                )}
              </div>
            )}

            {/* Bottom Accent Callout */}
            {slide.callout && (
              <div
                className={`rounded-xl border font-medium shrink-0 ${
                  fullscreen ? 'px-5 py-3 text-sm' : 'px-3.5 py-2 text-[11px] sm:text-xs'
                }`}
                style={{
                  backgroundColor: theme.accentSoftBg,
                  borderColor: theme.accentColor,
                  color: theme.titleColor,
                }}
              >
                {slide.callout}
              </div>
            )}
          </>
        )}
      </div>

      {/* Footer Strip */}
      <div
        className={`shrink-0 flex items-center justify-between border-t ${
          fullscreen ? 'px-12 py-3 text-xs' : 'px-6 sm:px-8 py-2 text-[10px]'
        }`}
        style={{
          borderColor: theme.borderColor,
          color: theme.mutedColor,
        }}
      >
        <span className="truncate">
          {subject || 'Техкарта AI'}
          {grade ? ` · ${grade} класс` : ''}
        </span>
        <span className="font-mono font-semibold tabular-nums shrink-0">
          {slideNumber} / {totalSlides}
        </span>
      </div>
    </div>
  );
}
