import type { LessonDraft } from '../types/lesson';

export interface SafeStorageResult {
  ok: boolean;
  quotaExceeded?: boolean;
  recoveredByTrimmingImages?: boolean;
  warning?: string;
}

function stripInlineDataImagesFromDraft(draft: LessonDraft): LessonDraft {
  if (!draft.presentation?.slides?.length) return draft;
  let changed = false;
  const slides = draft.presentation.slides.map((slide) => {
    if (slide.image?.src && slide.image.src.startsWith('data:')) {
      changed = true;
      return { ...slide, image: null };
    }
    return slide;
  });
  return changed
    ? {
        ...draft,
        presentation: {
          ...draft.presentation,
          slides,
        },
      }
    : draft;
}

export function safeSaveJsonToStorage(
  key: string,
  value: unknown,
  storage?: Pick<Storage, 'setItem'>
): SafeStorageResult {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target) return { ok: true };

  try {
    target.setItem(key, JSON.stringify(value));
    return { ok: true };
  } catch (err) {
    const isQuota =
      err instanceof Error &&
      (err.name === 'QuotaExceededError' ||
        err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
        /quota/i.test(err.message));

    if (isQuota && Array.isArray(value)) {
      try {
        const compacted = value.map((item) =>
          item && typeof item === 'object' && 'presentation' in item
            ? stripInlineDataImagesFromDraft(item as LessonDraft)
            : item
        );
        target.setItem(key, JSON.stringify(compacted));
        return {
          ok: true,
          quotaExceeded: true,
          recoveredByTrimmingImages: true,
          warning:
            'Хранилище браузера почти заполнено: встроенные изображения в архивных картах были сжаты для сохранности текстов.',
        };
      } catch {
        return {
          ok: false,
          quotaExceeded: true,
          warning:
            'Память браузера (LocalStorage) переполнена — изменения не сохранились локально. Скачайте резервную копию (JSON) или Word (.docx) и удалите старые черновики.',
        };
      }
    }

    if (isQuota && value && typeof value === 'object' && 'presentation' in value) {
      try {
        const compacted = stripInlineDataImagesFromDraft(value as LessonDraft);
        target.setItem(key, JSON.stringify(compacted));
        return {
          ok: true,
          quotaExceeded: true,
          recoveredByTrimmingImages: true,
          warning:
            'Хранилище браузера почти заполнено: встроенные изображения презентации не сохранены в черновик, чтобы сохранить текст технологической карты.',
        };
      } catch {
        return {
          ok: false,
          quotaExceeded: true,
          warning:
            'Не удалось автосохранить черновик: память браузера переполнена. Скачайте резервную копию JSON или экспортируйте карту в Word (.docx).',
        };
      }
    }

    return {
      ok: false,
      quotaExceeded: isQuota,
      warning:
        'Автосохранение в браузер временно недоступно (ограничение памяти или приватный режим). Рекомендуем скачать резервную копию JSON или файл Word.',
    };
  }
}

export function exportDraftAsJsonBackup(draft: LessonDraft): string {
  const safeName = `tehkarta_backup_${(draft.parameters?.topic || draft.subject || 'lesson')
    .replace(/[\\/:*?"<>|\s]+/g, '_')
    .slice(0, 48)}.json`;
  const blob = new Blob([JSON.stringify(draft, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return safeName;
}
