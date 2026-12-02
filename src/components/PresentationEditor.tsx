import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Copy,
  FileDown,
  Image as ImageIcon,
  Layers,
  Loader2,
  Play,
  Plus,
  Sparkles,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import type {
  LessonDraft,
  LessonPresentation,
  PresentationSlide,
  PresentationThemeId,
} from '../types/lesson';
import {
  buildPresentationFromDraft,
  createBlankSlide,
  deleteSlideById,
  duplicateSlideAt,
  PRESENTATION_THEMES,
  reorderSlides,
  SLIDE_LAYOUT_LABELS,
} from '../utils/presentationLogic';
import { exportPresentationToPptx } from '../utils/pptxExport';
import { SlideCanvas } from './SlideCanvas';
import { VisualSlideEditor } from './VisualSlideEditor';

interface PresentationEditorProps {
  draft: LessonDraft;
  presentation: LessonPresentation;
  isGenerating: boolean;
  aiError: string | null;
  onChange: (next: LessonPresentation) => void;
  onGenerateWithAi: () => void;
}

export function PresentationEditor({
  draft,
  presentation,
  isGenerating,
  aiError,
  onChange,
  onGenerateWithAi,
}: PresentationEditorProps) {
  const slides = presentation.slides ?? [];
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showPresenterNotes, setShowPresenterNotes] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [exportedFile, setExportedFile] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const safeIndex = Math.min(selectedIndex, Math.max(0, slides.length - 1));
  const activeSlide = slides[safeIndex];

  useEffect(() => {
    if (selectedIndex !== safeIndex) {
      setSelectedIndex(safeIndex);
    }
  }, [safeIndex, selectedIndex]);

  // Keyboard navigation in Full-Screen Presenter Mode
  useEffect(() => {
    if (!isFullscreen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsFullscreen(false);
      } else if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        setSelectedIndex((prev) => Math.min(slides.length - 1, prev + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setSelectedIndex((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFullscreen, slides.length]);

  const updateSlide = (patch: Partial<PresentationSlide>) => {
    if (!activeSlide) return;
    const nextSlides = slides.map((s, idx) => (idx === safeIndex ? { ...s, ...patch } : s));
    onChange({ ...presentation, slides: nextSlides });
  };

  const handleBuildFromPlan = () => {
    const built = buildPresentationFromDraft(draft);
    onChange({
      ...built,
      theme: presentation.theme,
    });
    setSelectedIndex(0);
  };

  const handleAddSlide = () => {
    const created = createBlankSlide(slides.length);
    const nextSlides = [...slides, created];
    onChange({ ...presentation, slides: nextSlides });
    setSelectedIndex(nextSlides.length - 1);
  };

  const handleDuplicate = (idx: number) => {
    const nextSlides = duplicateSlideAt(slides, idx);
    onChange({ ...presentation, slides: nextSlides });
    setSelectedIndex(idx + 1);
  };

  const handleDelete = (id: string, idx: number) => {
    if (slides.length <= 1) return;
    const nextSlides = deleteSlideById(slides, id);
    onChange({ ...presentation, slides: nextSlides });
    setSelectedIndex(Math.max(0, idx - 1));
  };

  const handleMove = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= slides.length) return;
    const nextSlides = reorderSlides(slides, idx, target);
    onChange({ ...presentation, slides: nextSlides });
    setSelectedIndex(target);
  };

  const handleExportPptx = async () => {
    if (slides.length === 0) return;
    setIsExporting(true);
    setExportError(null);
    try {
      const filename = await exportPresentationToPptx(draft, presentation);
      setExportedFile(filename);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Не удалось экспортировать презентацию в PowerPoint.'
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleReplaceActiveSlide = (nextSlide: PresentationSlide) => {
    const nextSlides = slides.map((s, idx) => (idx === safeIndex ? nextSlide : s));
    onChange({ ...presentation, slides: nextSlides });
  };

  return (
    <div className="space-y-5">
      {/* Studio Action Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-5 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Редактор презентации к уроку
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              Слайдов: {slides.length} · Формат 16:9 · Редактирование текста, макетов, заметок учителя и экспорт в PowerPoint (.pptx)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleBuildFromPlan}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Layers className="w-3.5 h-3.5 text-slate-600" />
              Собрать из плана
            </button>

            <button
              type="button"
              disabled={isGenerating}
              onClick={onGenerateWithAi}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 text-xs font-bold shadow-sm disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
            >
              {isGenerating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              {isGenerating ? 'Генерируем слайды...' : 'Сгенерировать с AI'}
            </button>

            <button
              type="button"
              disabled={slides.length === 0}
              onClick={() => setIsFullscreen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:border-amber-300 text-xs font-semibold text-slate-700 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5 text-amber-600" />
              Показ слайдов
            </button>

            <button
              type="button"
              disabled={slides.length === 0 || isExporting}
              onClick={handleExportPptx}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              {isExporting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileDown className="w-3.5 h-3.5" />
              )}
              Экспорт в PowerPoint (.pptx)
            </button>
          </div>
        </div>

        {/* Visual Theme Picker */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-semibold text-slate-600">Тема оформления:</span>
          <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Тема презентации">
            {(Object.keys(PRESENTATION_THEMES) as PresentationThemeId[]).map((themeKey) => {
              const t = PRESENTATION_THEMES[themeKey];
              const active = presentation.theme === themeKey;
              return (
                <button
                  key={themeKey}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onChange({ ...presentation, theme: themeKey })}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'border-amber-400 bg-amber-50/80 text-slate-900 font-semibold'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="w-3.5 h-3.5 rounded-full border border-slate-300 shrink-0"
                    style={{
                      background: `linear-gradient(135deg, ${t.canvasBg} 50%, ${t.accentColor} 50%)`,
                    }}
                  />
                  {t.name}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {exportedFile && (
        <div
          role="status"
          className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs sm:text-sm text-emerald-900 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>
            Презентация <strong className="font-semibold">{exportedFile}</strong> скачана в формате Microsoft PowerPoint (.pptx).
          </span>
        </div>
      )}

      {(aiError || exportError) && (
        <div role="alert" className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-800">
          {aiError || exportError}
        </div>
      )}

      {/* Empty State or Full Studio */}
      {slides.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center space-y-4">
          <div className="max-w-md mx-auto space-y-1.5">
            <h4 className="text-base font-bold text-slate-900">
              Презентация к уроку ещё не создана
            </h4>
            <p className="text-sm text-slate-500">
              Мгновенно соберите слайды из вашего поэтапного плана урока, доверьте генерацию AI-партнёру «Аура» или начните с чистого слайда.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={handleBuildFromPlan}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold cursor-pointer"
            >
              <Layers className="w-4 h-4" />
              Собрать из плана урока
            </button>
            <button
              type="button"
              disabled={isGenerating}
              onClick={onGenerateWithAi}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 text-sm font-bold cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              Сгенерировать с AI
            </button>
            <button
              type="button"
              onClick={handleAddSlide}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Создать пустой слайд
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Filmstrip: Slide Navigator */}
          <div className="lg:col-span-4 xl:col-span-3 bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-3.5 space-y-3">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-bold text-slate-700 tabular-nums">
                Слайды ({slides.length})
              </span>
              <button
                type="button"
                onClick={handleAddSlide}
                className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:text-amber-800 px-2 py-1 rounded-lg hover:bg-amber-50 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Слайд
              </button>
            </div>

            <div className="space-y-2 max-h-[640px] overflow-y-auto thin-scrollbar pr-0.5">
              {slides.map((slide, idx) => {
                const isSelected = idx === safeIndex;
                return (
                  <div
                    key={slide.id}
                    className={`rounded-xl border p-2.5 transition-all ${
                      isSelected
                        ? 'border-amber-400 bg-amber-50/70 shadow-[0_0_0_1px_rgba(245,158,11,0.35)]'
                        : 'border-slate-200/90 bg-white hover:border-slate-300'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedIndex(idx)}
                      className="w-full text-left cursor-pointer focus-visible:outline-none"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span className="font-mono font-bold text-amber-700 tabular-nums inline-flex items-center gap-1">
                          #{idx + 1}
                          {slide.image?.src && (
                            <ImageIcon
                              className="w-3 h-3 text-slate-400"
                              aria-label="Слайд с изображением"
                            />
                          )}
                        </span>
                        <span className="truncate">{SLIDE_LAYOUT_LABELS[slide.layout]}</span>
                      </div>
                      <p className="text-xs font-bold text-slate-900 mt-1 line-clamp-2 leading-snug">
                        {slide.title || 'Без заголовка'}
                      </p>
                    </button>

                    <div className="mt-2 pt-2 border-t border-slate-200/60 flex items-center justify-end gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMove(idx, -1)}
                        aria-label={`Переместить слайд ${idx + 1} вверх`}
                        className="p-1 rounded text-slate-400 hover:text-slate-900 hover:bg-white disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === slides.length - 1}
                        onClick={() => handleMove(idx, 1)}
                        aria-label={`Переместить слайд ${idx + 1} вниз`}
                        className="p-1 rounded text-slate-400 hover:text-slate-900 hover:bg-white disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicate(idx)}
                        aria-label={`Дублировать слайд ${idx + 1}`}
                        className="p-1 rounded text-slate-400 hover:text-amber-700 hover:bg-white cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={slides.length <= 1}
                        onClick={() => handleDelete(slide.id, idx)}
                        aria-label={`Удалить слайд ${idx + 1}`}
                        className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Stage: Interactive Visual Slide Editor + Teacher Speaker Notes */}
          {activeSlide && (
            <div className="lg:col-span-8 xl:col-span-9 space-y-4">
              <VisualSlideEditor
                draft={draft}
                slide={activeSlide}
                themeId={presentation.theme}
                slideNumber={safeIndex + 1}
                totalSlides={slides.length}
                onChangeSlide={handleReplaceActiveSlide}
              />

              {/* Compact Teacher Speaker Notes Card */}
              <section
                aria-label="Заметки для учителя к слайду"
                className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-4 sm:p-5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="slide-notes"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800"
                  >
                    <StickyNote className="w-3.5 h-3.5 text-amber-600" />
                    Заметки для учителя к слайду #{safeIndex + 1}
                  </label>
                  <span className="text-[11px] text-slate-400">
                    Видны в режиме докладчика и в PowerPoint
                  </span>
                </div>
                <textarea
                  id="slide-notes"
                  rows={2}
                  value={activeSlide.speakerNotes}
                  onChange={(e) => updateSlide({ speakerNotes: e.target.value })}
                  placeholder="Реплики учителя, тайминг, правильные ответы, методические акценты..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs sm:text-sm text-slate-800 leading-relaxed focus:border-amber-400 focus:outline-none"
                />
              </section>
            </div>
          )}
        </div>
      )}

      {/* Full-Screen Presenter Mode Modal */}
      {isFullscreen && activeSlide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Режим показа слайдов"
          className="fixed inset-0 z-50 bg-slate-950/95 flex flex-col justify-between p-4 sm:p-6"
        >
          {/* Presenter Top Bar */}
          <div className="flex items-center justify-between gap-4 text-slate-200 max-w-6xl w-full mx-auto">
            <div className="text-xs sm:text-sm font-semibold truncate">
              {draft.parameters.topic || draft.subject || 'Показ презентации'}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowPresenterNotes((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  showPresenterNotes
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                }`}
              >
                <StickyNote className="w-3.5 h-3.5" />
                Заметки учителя
              </button>
              <button
                type="button"
                onClick={() => setIsFullscreen(false)}
                aria-label="Закрыть показ слайдов"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold cursor-pointer"
              >
                <X className="w-4 h-4" />
                Выйти (Esc)
              </button>
            </div>
          </div>

          {/* Centered Widescreen Canvas */}
          <div className="flex-1 flex items-center justify-center my-4 min-h-0">
            <SlideCanvas
              slide={activeSlide}
              themeId={presentation.theme}
              slideNumber={safeIndex + 1}
              totalSlides={slides.length}
              subject={draft.subject}
              grade={draft.parameters.grade}
              fullscreen
            />
          </div>

          {/* Presenter Controls & Optional Speaker Notes */}
          <div className="max-w-6xl w-full mx-auto space-y-3">
            {showPresenterNotes && activeSlide.speakerNotes && (
              <div className="rounded-xl bg-slate-900 border border-slate-800 px-4 py-3 text-xs sm:text-sm text-slate-200 leading-relaxed">
                <span className="font-bold text-amber-400 mr-2">Заметки учителя:</span>
                {activeSlide.speakerNotes}
              </div>
            )}

            <div className="flex items-center justify-between gap-4">
              <button
                type="button"
                disabled={safeIndex === 0}
                onClick={() => setSelectedIndex((prev) => Math.max(0, prev - 1))}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs sm:text-sm font-semibold disabled:opacity-40 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Предыдущий
              </button>

              <span className="text-xs sm:text-sm font-mono font-semibold text-slate-300 tabular-nums">
                Слайд {safeIndex + 1} из {slides.length}
              </span>

              <button
                type="button"
                disabled={safeIndex === slides.length - 1}
                onClick={() => setSelectedIndex((prev) => Math.min(slides.length - 1, prev + 1))}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 text-xs sm:text-sm font-bold disabled:opacity-40 cursor-pointer"
              >
                Следующий
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
