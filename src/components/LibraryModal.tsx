import { BookMarked, FilePlus2, FolderOpen, Sparkles, Trash2, X } from 'lucide-react';
import type { LessonDraft } from '../types/lesson';
import { getCompletionPercentage } from '../utils/lessonLogic';

interface LibraryModalProps {
  isOpen: boolean;
  savedDrafts: LessonDraft[];
  currentDraftId: string;
  onClose: () => void;
  onSaveCurrent: () => void;
  onLoadDraft: (draft: LessonDraft) => void;
  onDeleteDraft: (id: string) => void;
  onLoadDemo: () => void;
  onResetNew: () => void;
}

export function LibraryModal({
  isOpen,
  savedDrafts,
  currentDraftId,
  onClose,
  onSaveCurrent,
  onLoadDraft,
  onDeleteDraft,
  onLoadDemo,
  onResetNew,
}: LibraryModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="library-modal-title"
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <BookMarked className="w-5 h-5 text-amber-600" />
            <h2 id="library-modal-title" className="text-lg font-bold text-slate-900">
              Библиотека технологических карт
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть библиотеку"
            className="w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6">
          {/* Quick Actions */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => {
                onSaveCurrent();
              }}
              className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <FolderOpen className="w-4 h-4" />
              Сохранить текущую
            </button>
            <button
              type="button"
              onClick={() => {
                onLoadDemo();
                onClose();
              }}
              className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-sm font-medium hover:bg-amber-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4 text-amber-600" />
              Загрузить пример урока
            </button>
            <button
              type="button"
              onClick={() => {
                onResetNew();
                onClose();
              }}
              className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <FilePlus2 className="w-4 h-4" />
              Новая карта с нуля
            </button>
          </div>

          {/* Saved Drafts List */}
          <div>
            <h3 className="text-sm font-semibold text-slate-800 mb-3">
              Сохранённые черновики ({savedDrafts.length})
            </h3>
            {savedDrafts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
                Пока нет сохранённых карт. Нажмите «Сохранить текущую», чтобы добавить рабочий проект в библиотеку браузера.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {savedDrafts.map((item) => {
                  const pct = getCompletionPercentage(item);
                  const isCurrent = item.id === currentDraftId;
                  return (
                    <li
                      key={item.id}
                      className={`px-4 py-3.5 flex items-center justify-between gap-4 ${
                        isCurrent ? 'bg-amber-50/40' : 'bg-white hover:bg-slate-50/70'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {item.parameters.topic || 'Без темы'}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          {item.subject || 'Предмет не выбран'} ·{' '}
                          {item.parameters.grade ? `${item.parameters.grade} класс` : 'Класс не указан'} ·{' '}
                          Готовность {pct}%
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            onLoadDraft(item);
                            onClose();
                          }}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:border-amber-400 hover:text-amber-800 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Открыть
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteDraft(item.id)}
                          aria-label={`Удалить карту ${item.parameters.topic || item.subject}`}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
