import PptxGenJS from 'pptxgenjs';
import type { LessonDraft, LessonPresentation, SlideImage } from '../types/lesson';
import { PRESENTATION_THEMES, sanitizePptxFilename } from './presentationLogic';

async function preparePptxImageData(
  image: SlideImage
): Promise<{ data?: string; path?: string } | null> {
  const src = image.src?.trim();
  if (!src) return null;

  // Rasterize inline SVG data URIs to crisp PNG so Microsoft PowerPoint displays them natively
  if (src.startsWith('data:image/svg+xml') && typeof document !== 'undefined') {
    try {
      const pngData = await new Promise<string>((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = 960;
          canvas.height = 720;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Canvas context unavailable'));
            return;
          }
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/png'));
        };
        img.onerror = () => reject(new Error('Failed to load SVG for PPTX export'));
        img.src = src;
      });
      return { data: pngData };
    } catch {
      return null;
    }
  }

  if (src.startsWith('data:image/')) {
    return { data: src };
  }

  if (src.startsWith('http://') || src.startsWith('https://')) {
    return { path: src };
  }

  return null;
}

export async function exportPresentationToPptx(
  draft: LessonDraft,
  presentation: LessonPresentation
): Promise<string> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE'; // 13.333 x 7.5 in (16:9)
  pptx.author = 'Техкарта AI';
  pptx.subject = draft.subject || 'Урок по ФГОС';
  pptx.title = draft.parameters.topic || 'Презентация к уроку';

  const theme = PRESENTATION_THEMES[presentation.theme] ?? PRESENTATION_THEMES.academic_amber;
  const totalSlides = presentation.slides.length;

  for (let idx = 0; idx < presentation.slides.length; idx++) {
    const slideData = presentation.slides[idx];
    const slide = pptx.addSlide();
    slide.background = { color: theme.pptxBg };

    // Top accent bar
    slide.addShape(pptx.ShapeType.rect, {
      x: 0,
      y: 0,
      w: 13.333,
      h: 0.1,
      fill: { color: theme.pptxAccent },
      line: { color: theme.pptxAccent, width: 0 },
    });

    // Footer slide number & subject
    slide.addText(
      `${draft.subject || 'Техкарта AI'}${draft.parameters.grade ? ` · ${draft.parameters.grade} класс` : ''}`,
      {
        x: 0.65,
        y: 7.05,
        w: 9,
        h: 0.3,
        fontFace: 'Calibri',
        fontSize: 10,
        color: theme.pptxMuted,
      }
    );
    slide.addText(`${idx + 1} / ${totalSlides}`, {
      x: 11.4,
      y: 7.05,
      w: 1.3,
      h: 0.3,
      align: 'right',
      fontFace: 'Calibri',
      fontSize: 10,
      bold: true,
      color: theme.pptxMuted,
    });

    if (slideData.speakerNotes) {
      slide.addNotes(slideData.speakerNotes);
    }

    const preparedImage = slideData.image ? await preparePptxImageData(slideData.image) : null;
    const hasImage = Boolean(preparedImage && slideData.image);
    const imgPos = slideData.image?.position ?? 'right';

    // Layout 1: Title Slide
    if (slideData.layout === 'title') {
      const textX = hasImage && imgPos === 'left' ? 5.25 : 0.85;
      const textW = hasImage ? 7.3 : 11.5;

      slide.addText(slideData.stageLabel.toUpperCase(), {
        x: textX,
        y: 1.25,
        w: textW,
        h: 0.4,
        fontFace: 'Calibri',
        fontSize: 13,
        bold: true,
        color: theme.pptxAccent,
      });

      slide.addText(slideData.title || 'Тема урока', {
        x: textX,
        y: 1.75,
        w: textW,
        h: 1.9,
        fontFace: 'Calibri',
        fontSize: hasImage ? 30 : 36,
        bold: true,
        color: theme.pptxTitle,
        valign: 'top',
      });

      if (slideData.subtitle) {
        slide.addText(slideData.subtitle, {
          x: textX,
          y: 3.7,
          w: textW,
          h: 1.1,
          fontFace: 'Calibri',
          fontSize: 16,
          color: theme.pptxBody,
          valign: 'top',
        });
      }

      if (slideData.callout) {
        slide.addShape(pptx.ShapeType.roundRect, {
          x: textX,
          y: 4.95,
          w: textW,
          h: 0.9,
          fill: { color: theme.pptxAccentSoft },
          line: { color: theme.pptxBorder, width: 1 },
          rectRadius: 0.08,
        });
        slide.addText(slideData.callout, {
          x: textX + 0.2,
          y: 5.05,
          w: textW - 0.4,
          h: 0.7,
          fontFace: 'Calibri',
          fontSize: 13,
          italic: true,
          color: theme.pptxTitle,
          valign: 'middle',
        });
      }

      if (slideData.bullets.length > 0) {
        slide.addText(slideData.bullets.join('   ·   '), {
          x: textX,
          y: 6.1,
          w: textW,
          h: 0.4,
          fontFace: 'Calibri',
          fontSize: 12,
          color: theme.pptxMuted,
        });
      }

      if (hasImage && preparedImage && slideData.image) {
        const imgX = imgPos === 'left' ? 0.65 : 8.55;
        slide.addImage({
          ...preparedImage,
          x: imgX,
          y: 1.45,
          w: 4.1,
          h: 3.8,
          sizing: {
            type: slideData.image.fit === 'cover' ? 'cover' : 'contain',
            w: 4.1,
            h: 3.8,
          },
        });
        if (slideData.image.caption) {
          slide.addText(slideData.image.caption, {
            x: imgX,
            y: 5.35,
            w: 4.1,
            h: 0.45,
            align: 'center',
            fontFace: 'Calibri',
            fontSize: 11,
            color: theme.pptxMuted,
          });
        }
      }

      continue;
    }

    // Shared Header for Content Layouts
    slide.addText(slideData.stageLabel, {
      x: 0.65,
      y: 0.42,
      w: 11.8,
      h: 0.32,
      fontFace: 'Calibri',
      fontSize: 12,
      bold: true,
      color: theme.pptxAccent,
    });

    slide.addText(slideData.title, {
      x: 0.65,
      y: 0.78,
      w: 12.0,
      h: 0.75,
      fontFace: 'Calibri',
      fontSize: 26,
      bold: true,
      color: theme.pptxTitle,
    });

    if (slideData.subtitle) {
      slide.addText(slideData.subtitle, {
        x: 0.65,
        y: 1.52,
        w: 12.0,
        h: 0.55,
        fontFace: 'Calibri',
        fontSize: 14,
        color: theme.pptxMuted,
      });
    }

    const contentH = slideData.callout ? 3.55 : 4.45;

    // Layout 2: Two Column Comparison
    if (slideData.layout === 'two_column') {
      // Left Column Card
      slide.addShape(pptx.ShapeType.roundRect, {
        x: 0.65,
        y: 2.2,
        w: 5.8,
        h: contentH,
        fill: { color: theme.pptxSurface },
        line: { color: theme.pptxBorder, width: 1 },
        rectRadius: 0.08,
      });

      const leftItems = slideData.bullets.map((b) => ({
        text: b,
        options: { bullet: true, breakLine: true, paraSpaceAfter: 8 },
      }));
      slide.addText(leftItems.length ? leftItems : [{ text: '—' }], {
        x: 0.9,
        y: 2.45,
        w: 5.3,
        h: contentH - 0.45,
        fontFace: 'Calibri',
        fontSize: 14,
        color: theme.pptxBody,
        valign: 'top',
      });

      // Right Column Card
      slide.addShape(pptx.ShapeType.roundRect, {
        x: 6.85,
        y: 2.2,
        w: 5.8,
        h: contentH,
        fill: { color: theme.pptxSurface },
        line: { color: theme.pptxBorder, width: 1 },
        rectRadius: 0.08,
      });

      if (slideData.rightColumnTitle) {
        slide.addText(slideData.rightColumnTitle, {
          x: 7.1,
          y: 2.4,
          w: 5.3,
          h: 0.4,
          fontFace: 'Calibri',
          fontSize: 15,
          bold: true,
          color: theme.pptxAccent,
        });
      }

      const rightItems = slideData.rightColumnBullets.map((b) => ({
        text: b,
        options: { bullet: true, breakLine: true, paraSpaceAfter: 8 },
      }));
      slide.addText(rightItems.length ? rightItems : [{ text: '—' }], {
        x: 7.1,
        y: slideData.rightColumnTitle ? 2.9 : 2.45,
        w: 5.3,
        h: contentH - (slideData.rightColumnTitle ? 0.9 : 0.45),
        fontFace: 'Calibri',
        fontSize: 14,
        color: theme.pptxBody,
        valign: 'top',
      });
    } else if (hasImage && preparedImage && slideData.image) {
      // Split Text Card + Visual Image Panel
      const textCardX = imgPos === 'left' ? 5.15 : 0.65;
      const textCardW = 7.5;
      const imgX = imgPos === 'left' ? 0.65 : 8.45;
      const imgW = 4.2;

      slide.addShape(pptx.ShapeType.roundRect, {
        x: textCardX,
        y: 2.2,
        w: textCardW,
        h: contentH,
        fill: { color: theme.pptxSurface },
        line: { color: theme.pptxBorder, width: 1 },
        rectRadius: 0.08,
      });

      const bulletRuns = slideData.bullets.map((b) => ({
        text: b,
        options: { bullet: true, breakLine: true, paraSpaceAfter: 9 },
      }));
      slide.addText(bulletRuns.length ? bulletRuns : [{ text: '—' }], {
        x: textCardX + 0.3,
        y: 2.45,
        w: textCardW - 0.6,
        h: contentH - 0.45,
        fontFace: 'Calibri',
        fontSize: 15,
        color: theme.pptxBody,
        valign: 'top',
      });

      const imgH = slideData.image.caption ? contentH - 0.45 : contentH;
      slide.addImage({
        ...preparedImage,
        x: imgX,
        y: 2.2,
        w: imgW,
        h: imgH,
        sizing: {
          type: slideData.image.fit === 'cover' ? 'cover' : 'contain',
          w: imgW,
          h: imgH,
        },
      });
      if (slideData.image.caption) {
        slide.addText(slideData.image.caption, {
          x: imgX,
          y: 2.2 + imgH + 0.06,
          w: imgW,
          h: 0.38,
          align: 'center',
          fontFace: 'Calibri',
          fontSize: 10.5,
          color: theme.pptxMuted,
        });
      }
    } else {
      // Standard Content / Objectives / Activity Card (Full Width)
      slide.addShape(pptx.ShapeType.roundRect, {
        x: 0.65,
        y: 2.2,
        w: 12.0,
        h: contentH,
        fill: { color: theme.pptxSurface },
        line: { color: theme.pptxBorder, width: 1 },
        rectRadius: 0.08,
      });

      const bulletRuns = slideData.bullets.map((b) => ({
        text: b,
        options: { bullet: true, breakLine: true, paraSpaceAfter: 10 },
      }));
      slide.addText(bulletRuns.length ? bulletRuns : [{ text: '—' }], {
        x: 0.95,
        y: 2.45,
        w: 11.4,
        h: contentH - 0.45,
        fontFace: 'Calibri',
        fontSize: 16,
        color: theme.pptxBody,
        valign: 'top',
      });
    }

    // Bottom Callout Box
    if (slideData.callout) {
      slide.addShape(pptx.ShapeType.roundRect, {
        x: 0.65,
        y: 6.0,
        w: 12.0,
        h: 0.78,
        fill: { color: theme.pptxAccentSoft },
        line: { color: theme.pptxAccent, width: 1 },
        rectRadius: 0.06,
      });
      slide.addText(slideData.callout, {
        x: 0.9,
        y: 6.08,
        w: 11.5,
        h: 0.62,
        fontFace: 'Calibri',
        fontSize: 13,
        bold: true,
        color: theme.pptxTitle,
        valign: 'middle',
      });
    }
  }

  const filename = sanitizePptxFilename(
    draft.subject,
    draft.parameters.grade,
    draft.parameters.topic
  );
  await pptx.writeFile({ fileName: filename });
  return filename;
}
