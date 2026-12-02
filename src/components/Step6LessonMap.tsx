import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BrainCircuit,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  FileCheck2,
  FileDown,
  FileSpreadsheet,
  FileText,
  Loader2,
  MessageSquare,
  Presentation,
  Printer,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  AURA_EXPERT_MODES,
  EXPERT_REVIEW_TARGETS,
  inferExpertModeForAuditDimension,
} from '../data/auraExpertModes';
import {
  COMMUNICATION_TONES,
  KEY_FOCUSES,
  PEDAGOGICAL_STYLES,
  PEDAGOGICAL_TECHNOLOGIES,
} from '../data/catalogs';
import { getPrimaryTechnologyById } from '../data/pedagogicalModels';
import { evaluateQualityPassport } from '../domain/qualityPassport';
import type {
  AiAuditVerdict,
  ExpertReviewTarget,
  ExpertReviewVerdict,
  FgosCardExtras,
  LessonDraft,
  PeerReviewAnnotation,
  PostLessonReflection,
  StepId,
} from '../types/lesson';
import {
  calculateGradeScale,
  calculateMaxRubricPoints,
  calculateTotalDuration,
  getStaleMaterialFlags,
  isExpertReviewStale,
} from '../utils/lessonLogic';
import {
  exportPeerReviewPackageJson,
  formatLessonMapAsMarkdown,
  formatStudentWorksheetAsMarkdown,
  parsePeerReviewPackageJson,
} from '../utils/lessonTextExport';
import { runTechnicalAudit } from '../utils/pedagogicalAudit';
import { buildPresentationFromDraft } from '../utils/presentationLogic';
import { exportPresentationToPptx } from '../utils/pptxExport';
import {
  exportAssessmentSheetToWord,
  exportLessonToWord,
  exportOperationalCardToWord,
  exportStudentWorksheetToWord,
} from '../utils/wordExport';

interface Step6LessonMapProps {
  draft: LessonDraft;
  isEnriching: boolean;
  isRunningAiAudit: boolean;
  aiError: string | null;
  onChangeExtras: (extras: FgosCardExtras) => void;
  onAddAuthorOverride?: (checkId: string, rationale: string) => void;
  onImportPeerReviewAnnotations?: (annotations: PeerReviewAnnotation[]) => void;
  onUpdatePeerAnnotationStatus?: (
    annotationId: string,
    status: PeerReviewAnnotation['status']
  ) => void;
  onSavePostReflection?: (
    reflection: Omit<PostLessonReflection, 'id' | 'lessonId'>
  ) => void;
  onEnrichFgos: () => void;
  onRunAiAudit: () => void;
  onOpenPresentationEditor: () => void;
  onJumpToStep: (step: StepId) => void;
}

const VERDICT_META: Record<
  AiAuditVerdict,
  { label: string; border: string; bg: string; text: string }
> = {
  strong: {
    label: 'Сильная проработка',
    border: 'border-emerald-200',
    bg: 'bg-emerald-50/40',
    text: 'text-emerald-800',
  },
  needs_work: {
    label: 'Требует уточнения',
    border: 'border-amber-200',
    bg: 'bg-amber-50/45',
    text: 'text-amber-800',
  },
  critical: {
    label: 'Критическое замечание',
    border: 'border-rose-200',
    bg: 'bg-rose-50/45',
    text: 'text-rose-800',
  },
  insufficient_data: {
    label: 'Недостаточно данных',
    border: 'border-slate-300',
    bg: 'bg-slate-100/70',
    text: 'text-slate-700',
  },
};

const STAGE_REVIEW_VERDICT_LABELS: Record<
  ExpertReviewVerdict,
  { label: string; color: string }
> = {
  approved: { label: 'Согласовано', color: 'text-emerald-700' },
  recommendations: { label: 'Есть рекомендации', color: 'text-amber-700' },
  contradictions: { label: 'Есть противоречия', color: 'text-rose-700' },
  insufficient_data: { label: 'Недостаточно данных', color: 'text-slate-600' },
};

const STAGE_REVIEW_ORDER: ExpertReviewTarget[] = [
  'parameters',
  'goals',
  'subjectContent',
  'technologies',
  'lessonPlan',
  'materials',
  'assessment',
];

export function Step6LessonMap({
  draft,
  isEnriching,
  isRunningAiAudit,
  aiError,
  onChangeExtras,
  onAddAuthorOverride,
  onImportPeerReviewAnnotations,
  onUpdatePeerAnnotationStatus,
  onSavePostReflection,
  onEnrichFgos,
  onRunAiAudit,
  onOpenPresentationEditor,
  onJumpToStep,
}: Step6LessonMapProps) {
  const [isExporting, setIsExporting] = useState<string | null>(null);
  const [isExportingPptx, setIsExportingPptx] = useState(false);
  const [copiedMarkdown, setCopiedMarkdown] = useState(false);
  const [copiedStudentMd, setCopiedStudentMd] = useState(false);
  const [auditFilter, setAuditFilter] = useState<'all' | 'issues'>('all');
  const [exportedFile, setExportedFile] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [overrideTargetId, setOverrideTargetId] = useState<string | null>(null);
  const [overrideRationale, setOverrideRationale] = useState('');
  const peerFileInputRef = useRef<HTMLInputElement>(null);

  // Post-lesson reflection form state
  const [reflWorked, setReflWorked] = useState('');
  const [reflTiming, setReflTiming] = useState('');
  const [reflDifficulties, setReflDifficulties] = useState('');
  const [reflNextTime, setReflNextTime] = useState('');
  const [reflSaved, setReflSaved] = useState(false);

  const styleTitle =
    PEDAGOGICAL_STYLES.find((s) => s.id === draft.agent.style)?.title ?? draft.agent.style;
  const toneTitle =
    COMMUNICATION_TONES.find((t) => t.id === draft.agent.tone)?.title ?? draft.agent.tone;
  const focusTitle =
    KEY_FOCUSES.find((f) => f.id === draft.agent.focus)?.title ?? draft.agent.focus;
  const primaryTech = getPrimaryTechnologyById(draft.primaryTechnologyId);
  const techTitles = draft.technologies
    .map((id) => PEDAGOGICAL_TECHNOLOGIES.find((t) => t.id === id)?.name ?? id)
    .join(', ');

  const totalMinutes = calculateTotalDuration(draft.stages);
  const maxPoints = calculateMaxRubricPoints(draft.materials.criteria);
  const gradeScale = calculateGradeScale(maxPoints);
  const technicalAudit = runTechnicalAudit(draft);
  const qualityPassport = useMemo(() => evaluateQualityPassport(draft), [draft]);
  const staleFlags = getStaleMaterialFlags(draft);
  const aiAudit = draft.aiAudit ?? null;
  const reviewAnnotations = draft.reviewAnnotations ?? [];

  const runWordExport = async (key: string, fn: () => Promise<string>) => {
    setIsExporting(key);
    setExportError(null);
    try {
      const filename = await fn();
      setExportedFile(filename);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Не удалось сформировать файл Word (.docx).'
      );
    } finally {
      setIsExporting(null);
    }
  };

  const handleExportWord = () => runWordExport('teacher', () => exportLessonToWord(draft));
  const handleExportStudentWorksheet = () =>
    runWordExport('student', () => exportStudentWorksheetToWord(draft));
  const handleExportAssessmentSheet = () =>
    runWordExport('assessment', () => exportAssessmentSheetToWord(draft));
  const handleExportOperationalCard = () =>
    runWordExport('operational', () => exportOperationalCardToWord(draft));

  const handleExportPeerReviewJson = () => {
    setExportError(null);
    try {
      const json = exportPeerReviewPackageJson(draft);
      const filename = `tehkarta_peer_review_${draft.id.slice(0, 12)}.json`;
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setExportedFile(filename);
    } catch {
      setExportError('Не удалось выгрузить пакет для методиста (.json).');
    }
  };

  const handleImportPeerReviewFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setExportError(null);
    if (!file) return;
    try {
      const raw = await file.text();
      const parsed = parsePeerReviewPackageJson(raw);
      onImportPeerReviewAnnotations?.(parsed.annotations ?? []);
      setExportedFile(`Импортировано замечаний: ${(parsed.annotations ?? []).length}`);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Не удалось прочитать JSON-файл комментариев.'
      );
    } finally {
      if (peerFileInputRef.current) peerFileInputRef.current.value = '';
    }
  };

  const handleCopyStudentMarkdown = async () => {
    setExportError(null);
    const text = formatStudentWorksheetAsMarkdown(draft);
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
      }
      setCopiedStudentMd(true);
      setTimeout(() => setCopiedStudentMd(false), 2600);
    } catch {
      setExportError('Не удалось скопировать рабочий лист ученика.');
    }
  };

  const handleExportPptx = async () => {
    setIsExportingPptx(true);
    setExportError(null);
    try {
      const deck =
        draft.presentation?.slides?.length > 0
          ? draft.presentation
          : buildPresentationFromDraft(draft);
      const filename = await exportPresentationToPptx(draft, deck);
      setExportedFile(filename);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Не удалось сформировать презентацию PowerPoint (.pptx).'
      );
    } finally {
      setIsExportingPptx(false);
    }
  };

  const handleCopyMarkdown = async () => {
    setExportError(null);
    const text = formatLessonMapAsMarkdown(draft);
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedMarkdown(true);
      setTimeout(() => setCopiedMarkdown(false), 2600);
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        setCopiedMarkdown(true);
        setTimeout(() => setCopiedMarkdown(false), 2600);
      } catch {
        setExportError('Не удалось скопировать текст карты в буфер обмена.');
      }
    }
  };

  const slideCount = draft.presentation?.slides?.length ?? 0;

  return (
    <div className="space-y-6">
      {/* Top Document Export Toolbar */}
      <div className="no-print bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900">
              Готовая технологическая карта урока по ФГОС
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5 tabular-nums">
              Этапов: {draft.stages.length} · Суммарное время: {totalMinutes} мин · Заданий:{' '}
              {draft.materials.worksheetTasks.length} · Слайдов: {slideCount}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isEnriching}
              onClick={onEnrichFgos}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-amber-300 hover:bg-amber-50/60 text-xs font-semibold text-slate-700 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
            >
              {isEnriching ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-amber-600" />
              )}
              Обогатить с AI
            </button>

            <button
              type="button"
              onClick={handleCopyMarkdown}
              data-testid="copy-lesson-markdown-btn"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-amber-300 hover:bg-amber-50/50 text-xs font-semibold text-slate-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copiedMarkdown ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedMarkdown ? 'Скопировано' : 'Копировать текст'}
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Печать / PDF
            </button>

            <button
              type="button"
              disabled={isExporting !== null}
              onClick={handleExportWord}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 text-xs sm:text-sm font-bold shadow-sm disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
            >
              {isExporting === 'teacher' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileDown className="w-4 h-4" />
              )}
              Карта учителя (.docx)
            </button>
          </div>
        </div>

        {/* 5 Separate Purpose-Built Exports Strip */}
        <div className="pt-3.5 border-t border-slate-100 space-y-2.5">
          <div className="text-xs font-bold text-slate-800">
            5 раздельных экспортов (рабочий лист ученика строго без ключей и ответов учителя)
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isExporting !== null}
              onClick={handleExportStudentWorksheet}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {isExporting === 'student' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileText className="w-3.5 h-3.5" />
              )}
              Лист ученика без ключей (.docx)
            </button>

            <button
              type="button"
              onClick={handleCopyStudentMarkdown}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              {copiedStudentMd ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedStudentMd ? 'Лист скопирован' : 'Копировать лист ученика'}
            </button>

            <button
              type="button"
              disabled={isExporting !== null}
              onClick={handleExportAssessmentSheet}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-amber-300 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {isExporting === 'assessment' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-3.5 h-3.5 text-amber-600" />
              )}
              Лист оценивания (.docx)
            </button>

            <button
              type="button"
              disabled={isExporting !== null}
              onClick={handleExportOperationalCard}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-amber-300 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {isExporting === 'operational' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ClipboardList className="w-3.5 h-3.5 text-sky-600" />
              )}
              Оперативная карта на стол (.docx)
            </button>

            <button
              type="button"
              onClick={handleExportPeerReviewJson}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-indigo-300 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              <FileCheck2 className="w-3.5 h-3.5 text-indigo-600" />
              Пакет методисту (.json)
            </button>

            <input
              ref={peerFileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportPeerReviewFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => peerFileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-slate-500" />
              Импорт правок методиста
            </button>
          </div>
        </div>

        {/* Linked Lesson Presentation Strip */}
        <div className="pt-3.5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-slate-600">
            <Presentation className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <strong className="text-slate-900">Презентация к уроку:</strong>{' '}
              {slideCount > 0
                ? `${slideCount} слайдов готово к показу и выгрузке в PowerPoint`
                : 'можно мгновенно собрать из плана урока или сгенерировать с AI'}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenPresentationEditor}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-amber-300 text-xs font-semibold text-slate-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              Редактировать слайды
            </button>
            <button
              type="button"
              disabled={isExportingPptx}
              onClick={handleExportPptx}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
            >
              {isExportingPptx ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileDown className="w-3.5 h-3.5" />
              )}
              Скачать .pptx
            </button>
          </div>
        </div>
      </div>

      {exportedFile && (
        <div
          role="status"
          className="no-print rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-900 flex items-center gap-2.5"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>
            Файл <strong className="font-semibold">{exportedFile}</strong> успешно сформирован и загружен.
          </span>
        </div>
      )}

      {(aiError || exportError) && (
        <div role="alert" className="no-print rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-800">
          {aiError || exportError}
        </div>
      )}

      {/* 4-LEVEL QUALITY PASSPORT (L1–L4) — Non-compensatory critical blockers + AuthorOverride */}
      <section
        aria-labelledby="quality-passport-heading"
        className="no-print bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3
              id="quality-passport-heading"
              className="text-base font-bold text-slate-900 flex items-center gap-2"
            >
              {qualityPassport.overallStatus === 'blocked_critical' ? (
                <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0" />
              ) : (
                <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
              )}
              Паспорт качества технологической карты (4 уровня: L1–L4)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              L1 (структура и 3 оси источников) строго отделён от L2 (смысловая верификация утверждений по фрагментам). Критические блокеры не перекрываются другими проверками.
            </p>
          </div>
          <span
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
              qualityPassport.overallStatus === 'blocked_critical'
                ? 'bg-rose-50 border-rose-300 text-rose-800'
                : qualityPassport.overallStatus === 'needs_revision'
                ? 'bg-amber-50 border-amber-300 text-amber-900'
                : 'bg-emerald-50 border-emerald-300 text-emerald-800'
            }`}
          >
            {qualityPassport.overallLabel}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {qualityPassport.levels.map((lvl) => (
            <div
              key={lvl.level}
              className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-900">{lvl.title}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{lvl.subtitle}</div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                    lvl.status === 'critical'
                      ? 'bg-rose-100 text-rose-800'
                      : lvl.status === 'warn'
                      ? 'bg-amber-100 text-amber-900'
                      : lvl.status === 'pass'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {lvl.passCount}/{lvl.items.length} ОК
                </span>
              </div>

              <div className="space-y-2">
                {lvl.items.map((item) => (
                  <div
                    key={item.id}
                    className={`rounded-lg border p-2.5 text-xs space-y-1.5 bg-white ${
                      item.status === 'critical'
                        ? 'border-rose-300'
                        : item.status === 'warn'
                        ? 'border-amber-200'
                        : item.status === 'overridden'
                        ? 'border-sky-200'
                        : 'border-slate-200/80'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-slate-900 leading-snug">
                        {item.title}
                      </span>
                      <span
                        className={`text-[10px] font-bold shrink-0 ${
                          item.status === 'critical'
                            ? 'text-rose-700'
                            : item.status === 'warn'
                            ? 'text-amber-800'
                            : item.status === 'overridden'
                            ? 'text-sky-700'
                            : item.status === 'pass'
                            ? 'text-emerald-700'
                            : 'text-slate-500'
                        }`}
                      >
                        {item.status === 'critical'
                          ? 'Блокер'
                          : item.status === 'warn'
                          ? 'Уточнить'
                          : item.status === 'overridden'
                          ? 'Авторское решение'
                          : item.status === 'pass'
                          ? 'Подтверждено'
                          : 'Не проверялось'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">{item.summary}</p>
                    {item.authorOverrideRationale && (
                      <p className="text-[11px] text-sky-800 bg-sky-50 rounded px-2 py-1">
                        Обоснование педагога: {item.authorOverrideRationale}
                      </p>
                    )}

                    {(item.status === 'critical' ||
                      item.status === 'warn' ||
                      item.status === 'not_checked') && (
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => onJumpToStep(item.targetStep)}
                          className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-amber-800 hover:underline cursor-pointer"
                        >
                          Перейти к шагу {item.targetStep}
                          <ArrowUpRight className="w-3 h-3" />
                        </button>
                        {!item.isCriticalBlocker && onAddAuthorOverride && (
                          <button
                            type="button"
                            onClick={() => {
                              setOverrideTargetId(overrideTargetId === item.id ? null : item.id);
                              setOverrideRationale('');
                            }}
                            className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 hover:underline cursor-pointer"
                          >
                            Зафиксировать авторское решение
                          </button>
                        )}
                      </div>
                    )}

                    {overrideTargetId === item.id && onAddAuthorOverride && (
                      <div className="flex gap-1.5 pt-1">
                        <input
                          type="text"
                          value={overrideRationale}
                          onChange={(e) => setOverrideRationale(e.target.value)}
                          placeholder="Краткое методическое обоснование..."
                          className="flex-1 rounded border border-slate-200 px-2 py-1 text-[11px]"
                        />
                        <button
                          type="button"
                          disabled={!overrideRationale.trim()}
                          onClick={() => {
                            onAddAuthorOverride(item.id, overrideRationale.trim());
                            setOverrideTargetId(null);
                            setOverrideRationale('');
                          }}
                          className="px-2.5 py-1 rounded bg-slate-900 text-white text-[11px] font-semibold disabled:opacity-40 cursor-pointer"
                        >
                          Сохранить
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Peer Review Annotations Panel (if imported from methodist/colleague) */}
      {reviewAnnotations.length > 0 && (
        <section className="no-print bg-white rounded-2xl border border-indigo-200 p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <MessageSquare className="w-4 h-4 text-indigo-600" />
            Комментарии методиста / коллеги ({reviewAnnotations.length})
          </h3>
          <div className="space-y-2">
            {reviewAnnotations.map((ann) => (
              <div
                key={ann.id}
                className="rounded-xl border border-slate-200 bg-slate-50/40 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div>
                  <div className="font-semibold text-slate-900">
                    {ann.authorName} ({ann.authorRole}) ·{' '}
                    <span className="text-slate-500">{ann.section}</span>
                  </div>
                  <p className="text-slate-700 mt-0.5">{ann.comment}</p>
                </div>
                {onUpdatePeerAnnotationStatus && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onUpdatePeerAnnotationStatus(ann.id, 'resolved')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        ann.status === 'resolved'
                          ? 'bg-emerald-600 text-white'
                          : 'border border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      Учтено
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdatePeerAnnotationStatus(ann.id, 'author_kept')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        ann.status === 'author_kept'
                          ? 'bg-slate-700 text-white'
                          : 'border border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      Авторский вариант
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TIER 1: Honest Deterministic Technical Verification (Free) */}
      <section
        aria-labelledby="technical-audit-heading"
        data-testid="technical-audit-panel"
        className="no-print bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex items-start gap-3 flex-1 min-w-0">
            <span
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                technicalAudit.status === 'ready'
                  ? 'bg-emerald-50 text-emerald-700'
                  : technicalAudit.status === 'needs_review'
                  ? 'bg-amber-50 text-amber-700'
                  : 'bg-rose-50 text-rose-700'
              }`}
            >
              <ShieldCheck className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2 id="technical-audit-heading" className="text-base font-bold text-slate-900">
                Уровень 1 · Программная техническая проверка (бесплатно)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                Проверяет формальные инварианты: порядок этапов технологии, положительный хронометраж, заполненность полей, шкалу оценивания и синхронность разделов.
              </p>
            </div>
          </div>

          <div className="text-left sm:text-right shrink-0">
            <div
              data-testid="technical-audit-summary"
              className="text-lg font-extrabold text-slate-900 tabular-nums leading-tight"
            >
              Пройдено {technicalAudit.passedCount} из {technicalAudit.totalCount}
            </div>
            <div
              className={`text-xs font-bold mt-0.5 ${
                technicalAudit.status === 'ready'
                  ? 'text-emerald-700'
                  : technicalAudit.status === 'needs_review'
                  ? 'text-amber-700'
                  : 'text-rose-700'
              }`}
            >
              {technicalAudit.statusLabel}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {technicalAudit.checks.map((check) => (
            <div
              key={check.id}
              data-testid={`tech-check-${check.id}`}
              className={`rounded-xl border p-3.5 flex flex-col justify-between gap-2 ${
                check.status === 'pass'
                  ? 'border-emerald-200/80 bg-emerald-50/30'
                  : check.status === 'warn'
                  ? 'border-amber-200/90 bg-amber-50/40'
                  : 'border-rose-200/90 bg-rose-50/40'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-start gap-1.5 text-xs font-bold text-slate-900 leading-snug">
                  {check.status === 'pass' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  ) : check.status === 'warn' ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <span>{check.title}</span>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed">{check.summary}</p>
                <p className="text-[11px] text-slate-500 leading-snug">{check.recommendation}</p>
              </div>
              {check.status !== 'pass' && (
                <button
                  type="button"
                  onClick={() => onJumpToStep(check.targetStep)}
                  className="self-start inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 hover:text-amber-950 cursor-pointer"
                >
                  Перейти к шагу {check.targetStep}
                  <ArrowUpRight className="w-3 h-3" />
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Stage-by-Stage Expertise Summary (Steps 2-5) */}
      {(() => {
        const reviews = draft.expertReviews ?? {};
        const completedTargets = STAGE_REVIEW_ORDER.filter((t) => Boolean(reviews[t]));
        if (completedTargets.length === 0) return null;
        return (
          <section
            aria-label="Сводка поэтапной экспертизы"
            data-testid="step6-stage-reviews-summary"
            className="no-print bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-5 sm:p-6 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Поэтапная экспертиза блоков (шаги 2–5)
              </h2>
              <span className="text-xs font-semibold text-slate-500 tabular-nums">
                Проверено блоков: {completedTargets.length} из {STAGE_REVIEW_ORDER.length}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {completedTargets.map((target) => {
                const review = reviews[target]!;
                const spec = EXPERT_REVIEW_TARGETS[target];
                const stale = isExpertReviewStale(draft, target);
                const verdictInfo = STAGE_REVIEW_VERDICT_LABELS[review.verdict];
                const decisionLabel =
                  review.teacherDecision === 'accepted'
                    ? 'Согласовано педагогом'
                    : review.teacherDecision === 'keep_own'
                    ? 'Авторский вариант'
                    : 'Ожидает решения';
                return (
                  <div
                    key={target}
                    className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 flex flex-col justify-between gap-2"
                  >
                    <div className="space-y-1">
                      <div className="text-xs font-bold text-slate-900 leading-snug">
                        {spec.title}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                        <span className={`font-bold ${verdictInfo.color}`}>{verdictInfo.label}</span>
                        <span className="text-slate-300">·</span>
                        <span className="text-slate-600">{decisionLabel}</span>
                        {stale && (
                          <span className="text-amber-700 font-semibold">· устарело</span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onJumpToStep(spec.step)}
                      className="self-start inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 hover:text-amber-950 cursor-pointer"
                    >
                      К шагу {spec.step}
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })()}

      {/* TIER 2: Deep AI Methodological Expertise by Aura */}
      <section
        aria-labelledby="ai-audit-heading"
        data-testid="ai-audit-panel"
        className="no-print bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex items-start gap-3 flex-1 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <BrainCircuit className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2 id="ai-audit-heading" className="text-base font-bold text-slate-900">
                Уровень 2 · Содержательная методическая экспертиза Ауры (AI)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                14 критериев по 5 экспертным режимам Ауры: целеполагание и ФРП, научная точность, реальные механизмы технологий, готовность дидактики, хронометраж и выявление шаблонности ИИ.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isRunningAiAudit}
            onClick={onRunAiAudit}
            data-testid="run-ai-audit-btn"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {isRunningAiAudit ? (
              <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
            ) : (
              <Sparkles className="w-4 h-4 text-amber-400" />
            )}
            {isRunningAiAudit
              ? 'Аура анализирует карту...'
              : aiAudit
              ? 'Повторить экспертизу Ауры'
              : 'Запустить экспертизу Ауры'}
          </button>
        </div>

        {aiAudit && staleFlags.aiAuditStale && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2 text-xs text-amber-900 flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>
              После последней экспертизы карта урока была изменена. Нажмите «Повторить экспертизу Ауры» для актуального разбора.
            </span>
          </div>
        )}

        {!aiAudit ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 px-5 py-5 text-xs text-slate-600 leading-relaxed space-y-2.5">
            <p>
              Техническая проверка выше контролирует только формальную структуру, минуты и полноту полей. Содержательная экспертиза Ауры оценивает карту по <strong>14 методическим критериям</strong> в 5 профессиональных профилях:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 pt-1">
              {AURA_EXPERT_MODES.map((m) => (
                <div
                  key={m.id}
                  className="rounded-lg bg-white border border-slate-200/80 px-2.5 py-2"
                >
                  <div className="text-[11px] font-bold text-slate-900">
                    <span className="font-mono text-amber-700 mr-1">{m.code}</span>
                    {m.shortLabel}
                  </div>
                  <div className="text-[11px] text-slate-500 leading-snug mt-0.5">
                    {m.focusSummary}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Overall Summary */}
            <div
              className={`rounded-xl border p-4 space-y-2.5 ${VERDICT_META[aiAudit.overallVerdict].border} ${VERDICT_META[aiAudit.overallVerdict].bg}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={`text-xs font-extrabold ${VERDICT_META[aiAudit.overallVerdict].text}`}>
                  Итог экспертизы: {VERDICT_META[aiAudit.overallVerdict].label}
                </span>
                <span className="text-[11px] text-slate-500 tabular-nums">
                  Критериев: {aiAudit.dimensions.length} ·{' '}
                  {new Date(aiAudit.generatedAt).toLocaleTimeString('ru-RU', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-800 leading-relaxed">
                {aiAudit.executiveSummary}
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                {aiAudit.strengths.length > 0 && (
                  <div className="rounded-lg bg-white/80 border border-emerald-200/70 p-3 space-y-1">
                    <div className="text-[11px] font-bold text-emerald-800">Сильные стороны</div>
                    <ul className="list-disc pl-4 text-xs text-slate-700 space-y-0.5">
                      {aiAudit.strengths.map((s, idx) => (
                        <li key={`str-${idx}`}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {aiAudit.criticalRisks.length > 0 && (
                  <div className="rounded-lg bg-white/80 border border-rose-200/70 p-3 space-y-1">
                    <div className="text-[11px] font-bold text-rose-800">Риски и зоны внимания</div>
                    <ul className="list-disc pl-4 text-xs text-slate-700 space-y-0.5">
                      {aiAudit.criticalRisks.map((r, idx) => (
                        <li key={`risk-${idx}`}>{r}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>

            {/* Filter Toolbar */}
            {(() => {
              const issueCount = aiAudit.dimensions.filter((d) => d.verdict !== 'strong').length;
              return (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-600 tabular-nums">
                    Разбор по 5 компетенциям Ауры
                  </div>
                  <div
                    role="group"
                    aria-label="Фильтр критериев экспертизы"
                    className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => setAuditFilter('all')}
                      className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer tabular-nums ${
                        auditFilter === 'all'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Все ({aiAudit.dimensions.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setAuditFilter('issues')}
                      className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer tabular-nums ${
                        auditFilter === 'issues'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Только замечания ({issueCount})
                    </button>
                  </div>
                </div>
              );
            })()}

            {/* Dimensions Grouped by the 5 Expert Modes of Aura */}
            <div className="space-y-4" data-testid="ai-audit-groups">
              {AURA_EXPERT_MODES.map((mode) => {
                const modeDims = aiAudit.dimensions.filter((d) => {
                  const resolvedMode = d.expertMode ?? inferExpertModeForAuditDimension(d.id);
                  if (resolvedMode !== mode.id) return false;
                  if (auditFilter === 'issues' && d.verdict === 'strong') return false;
                  return true;
                });
                if (modeDims.length === 0) return null;
                const issuesInGroup = modeDims.filter((d) => d.verdict !== 'strong').length;
                return (
                  <div
                    key={mode.id}
                    data-testid={`audit-group-${mode.id}`}
                    className="rounded-xl border border-slate-200/80 bg-slate-50/40 p-3.5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-2">
                      <div>
                        <span className="font-mono text-xs font-bold text-amber-700">
                          {mode.code}
                        </span>
                        <span className="text-slate-300 mx-1.5" aria-hidden="true">·</span>
                        <span className="text-xs font-bold text-slate-900">{mode.title}</span>
                      </div>
                      <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                        {issuesInGroup === 0
                          ? `Без замечаний (${modeDims.length})`
                          : `Замечаний: ${issuesInGroup} из ${modeDims.length}`}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {modeDims.map((dim) => {
                        const meta = VERDICT_META[dim.verdict];
                        return (
                          <div
                            key={dim.id}
                            className={`rounded-xl border p-3.5 bg-white flex flex-col justify-between gap-2 ${meta.border}`}
                          >
                            <div className="space-y-1.5">
                              <div className="flex items-start justify-between gap-2">
                                <h3 className="text-xs font-bold text-slate-900 leading-snug">
                                  {dim.title}
                                </h3>
                                <span className={`text-[11px] font-bold shrink-0 ${meta.text}`}>
                                  {meta.label}
                                </span>
                              </div>
                              <p className="text-xs text-slate-700 leading-relaxed">
                                {dim.analysis}
                              </p>
                              {dim.concreteFix && (
                                <p className="text-[11px] text-slate-600 leading-snug">
                                  <strong className="text-slate-800">Что улучшить: </strong>
                                  {dim.concreteFix}
                                </p>
                              )}
                            </div>
                            {dim.verdict !== 'strong' && (
                              <button
                                type="button"
                                onClick={() => onJumpToStep(dim.targetStep)}
                                className="self-start inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 hover:text-amber-950 cursor-pointer"
                              >
                                Исправить на шаге {dim.targetStep}
                                <ArrowUpRight className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {auditFilter === 'issues' &&
                aiAudit.dimensions.every((d) => d.verdict === 'strong') && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 px-4 py-3 text-xs text-emerald-900">
                    Все {aiAudit.dimensions.length} критериев получили оценку «Сильная проработка». Переключите фильтр на «Все», чтобы просмотреть подробный разбор.
                  </div>
                )}
            </div>
          </div>
        )}
      </section>

      {/* Printable Official FGOS Document Canvas */}
      <article className="print-full bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_18px_rgba(15,23,42,0.04)] p-6 sm:p-10 space-y-8">
        {/* Document Title */}
        <header className="text-center border-b border-slate-200 pb-6 space-y-2">
          <p className="text-xs font-semibold text-amber-700 tracking-wide">
            Технологическая карта урока · {draft.parameters.fgosLevel}
          </p>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
            {draft.parameters.topic || 'Тема урока не указана'}
          </h2>
          <p className="text-sm text-slate-600 tabular-nums">
            {draft.subject || 'Предмет не выбран'} ·{' '}
            {draft.parameters.grade ? `${draft.parameters.grade} класс` : 'Класс не указан'} ·{' '}
            {draft.parameters.durationMinutes} мин ·{' '}
            {draft.parameters.level === 'advanced' ? 'Продвинутый уровень' : 'Базовый уровень'}
          </p>
        </header>

        {/* Section 1: Passport Table */}
        <section className="space-y-3">
          <h3 className="text-base font-bold text-slate-900">1. Паспорт урока</h3>
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <tbody className="divide-y divide-slate-200">
                <tr>
                  <th className="w-1/3 bg-slate-50/90 p-3 font-semibold text-slate-700 align-top">
                    Тип урока по ФГОС
                  </th>
                  <td className="p-2.5 text-slate-800">
                    <input
                      type="text"
                      aria-label="Тип урока по ФГОС"
                      value={draft.fgosExtras.lessonType}
                      onChange={(e) =>
                        onChangeExtras({ ...draft.fgosExtras, lessonType: e.target.value })
                      }
                      className="w-full rounded-lg border border-transparent hover:border-slate-200 focus:border-amber-400 focus:bg-white bg-transparent px-2 py-1 focus:outline-none"
                    />
                  </td>
                </tr>
                <tr>
                  <th className="bg-slate-50/90 p-3 font-semibold text-slate-700 align-top">УМК</th>
                  <td className="p-3 text-slate-800">{draft.parameters.umk || '—'}</td>
                </tr>
                <tr>
                  <th className="bg-slate-50/90 p-3 font-semibold text-slate-700 align-top">
                    Требования ФГОС / ФОП
                  </th>
                  <td className="p-3 text-slate-800">
                    {[
                      draft.parameters.fgosLevel,
                      draft.parameters.includeFipi ? 'Учёт кодификатора ФИПИ (ОГЭ/ЕГЭ)' : null,
                      draft.parameters.includeVpr ? 'Учёт заданий ВПР' : null,
                      draft.parameters.inclusiveClass
                        ? `Инклюзивный класс${draft.parameters.inclusiveNotes ? ` (${draft.parameters.inclusiveNotes})` : ''}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </td>
                </tr>
                <tr>
                  <th className="bg-slate-50/90 p-3 font-semibold text-slate-700 align-top">
                    Ведущая технология (структура)
                  </th>
                  <td className="p-3 text-slate-900 font-medium">{primaryTech.name}</td>
                </tr>
                <tr>
                  <th className="bg-slate-50/90 p-3 font-semibold text-slate-700 align-top">
                    Дополнительные технологии
                  </th>
                  <td className="p-3 text-slate-800">{techTitles || '—'}</td>
                </tr>
                <tr>
                  <th className="bg-slate-50/90 p-3 font-semibold text-slate-700 align-top">
                    Персонализация AI-агента
                  </th>
                  <td className="p-3 text-slate-800">
                    {styleTitle} стиль · {toneTitle} тон · Фокус: {focusTitle}
                    {draft.agent.credo ? ` · Кредо: «${draft.agent.credo}»` : ''}
                  </td>
                </tr>
                <tr>
                  <th className="bg-slate-50/90 p-3 font-semibold text-slate-700 align-top">
                    Сверхзадача (воспитательный идеал)
                  </th>
                  <td className="p-3 text-slate-800">{draft.parameters.superObjective || '—'}</td>
                </tr>
                {draft.parameters.valueOrientations?.trim() && (
                  <tr>
                    <th className="bg-slate-50/90 p-3 font-semibold text-slate-700 align-top">
                      Ценностные ориентиры (ФОП)
                    </th>
                    <td className="p-3 text-slate-800">{draft.parameters.valueOrientations}</td>
                  </tr>
                )}
                {draft.parameters.workProgramRequirements?.trim() && (
                  <tr>
                    <th className="bg-slate-50/90 p-3 font-semibold text-slate-700 align-top">
                      Требования рабочей программы (ФРП)
                    </th>
                    <td className="p-3 text-slate-800">{draft.parameters.workProgramRequirements}</td>
                  </tr>
                )}
                {draft.parameters.textbookParagraph?.trim() && (
                  <tr>
                    <th className="bg-slate-50/90 p-3 font-semibold text-slate-700 align-top">
                      Опора на параграф учебника
                    </th>
                    <td className="p-3 text-slate-800">{draft.parameters.textbookParagraph}</td>
                  </tr>
                )}
                <tr>
                  <th className="bg-slate-50/90 p-3 font-semibold text-slate-700 align-top">
                    Главная цель урока
                  </th>
                  <td className="p-3 text-slate-900 font-medium">{draft.goals.mainGoal || '—'}</td>
                </tr>
                <tr>
                  <th className="bg-slate-50/90 p-3 font-semibold text-slate-700 align-top">
                    Образовательная задача
                  </th>
                  <td className="p-3 text-slate-800">{draft.goals.educationalTask || '—'}</td>
                </tr>
                <tr>
                  <th className="bg-slate-50/90 p-3 font-semibold text-slate-700 align-top">
                    Развивающая задача
                  </th>
                  <td className="p-3 text-slate-800">{draft.goals.developmentalTask || '—'}</td>
                </tr>
                <tr>
                  <th className="bg-slate-50/90 p-3 font-semibold text-slate-700 align-top">
                    Воспитательная задача
                  </th>
                  <td className="p-3 text-slate-800">{draft.goals.upbringingTask || '—'}</td>
                </tr>
                <tr>
                  <th className="bg-slate-50/90 p-3 font-semibold text-slate-700 align-top">
                    Оборудование и цифровые ресурсы
                  </th>
                  <td className="p-3 text-slate-800">
                    {[...draft.fgosExtras.equipment, ...draft.fgosExtras.digitalResources].join('; ') || '—'}
                  </td>
                </tr>
                {draft.fgosExtras.interdisciplinaryLinks && (
                  <tr>
                    <th className="bg-slate-50/90 p-3 font-semibold text-slate-700 align-top">
                      Межпредметные связи
                    </th>
                    <td className="p-3 text-slate-800">{draft.fgosExtras.interdisciplinaryLinks}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Section 2: Planned Results */}
        <section className="space-y-3">
          <h3 className="text-base font-bold text-slate-900">2. Планируемые результаты обучения</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-xl border border-slate-200 p-4 space-y-2">
              <h4 className="text-xs font-bold text-amber-800">Предметные результаты</h4>
              <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-4 leading-relaxed">
                {draft.goals.subjectResults.length > 0 ? (
                  draft.goals.subjectResults.map((r, i) => <li key={`sr-${i}`}>{r}</li>)
                ) : (
                  <li className="text-slate-400">Не заполнены</li>
                )}
              </ul>
            </div>

            <div className="rounded-xl border border-slate-200 p-4 space-y-2.5">
              <h4 className="text-xs font-bold text-amber-800">Метапредметные (УУД)</h4>
              <div className="space-y-2 text-xs text-slate-700 leading-relaxed">
                <div>
                  <span className="font-semibold text-slate-900">Познавательные: </span>
                  {draft.goals.cognitiveUud.join('; ') || '—'}
                </div>
                <div>
                  <span className="font-semibold text-slate-900">Регулятивные: </span>
                  {draft.goals.regulatoryUud.join('; ') || '—'}
                </div>
                <div>
                  <span className="font-semibold text-slate-900">Коммуникативные: </span>
                  {draft.goals.communicativeUud.join('; ') || '—'}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 p-4 space-y-2">
              <h4 className="text-xs font-bold text-amber-800">Личностные результаты</h4>
              <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-4 leading-relaxed">
                {draft.goals.personalResults.length > 0 ? (
                  draft.goals.personalResults.map((r, i) => <li key={`pr-${i}`}>{r}</li>)
                ) : (
                  <li className="text-slate-400">Не заполнены</li>
                )}
              </ul>
            </div>
          </div>
        </section>

        {/* Section 1B & 2B: UbD Lesson Concept & Subject Content Core */}
        {(draft.concept?.lessonMetaphor ||
          draft.concept?.problemQuestion ||
          draft.concept?.bigIdea ||
          (draft.subjectContent?.keyConcepts ?? []).length > 0) && (
          <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(draft.concept?.lessonMetaphor ||
              draft.concept?.problemQuestion ||
              draft.concept?.bigIdea) && (
              <div className="rounded-xl border border-amber-200/80 bg-amber-50/35 p-4 space-y-2 text-xs">
                <h4 className="font-bold text-amber-900">
                  Концепция урока (Understanding by Design)
                </h4>
                {draft.concept.lessonMetaphor && (
                  <p className="text-slate-700">
                    <strong className="text-slate-900">Метафора: </strong>
                    {draft.concept.lessonMetaphor}
                  </p>
                )}
                {draft.concept.mainConflict && (
                  <p className="text-slate-700">
                    <strong className="text-slate-900">Противоречие: </strong>
                    {draft.concept.mainConflict}
                  </p>
                )}
                {draft.concept.problemQuestion && (
                  <p className="text-slate-700">
                    <strong className="text-slate-900">Проблемный вопрос: </strong>
                    {draft.concept.problemQuestion}
                  </p>
                )}
                {draft.concept.bigIdea && (
                  <p className="text-slate-700">
                    <strong className="text-slate-900">Большая идея: </strong>
                    {draft.concept.bigIdea}
                  </p>
                )}
              </div>
            )}

            {((draft.subjectContent?.keyConcepts ?? []).length > 0 ||
              (draft.subjectContent?.lessonPlanOutline ?? []).length > 0) && (
              <div className="rounded-xl border border-slate-200 p-4 space-y-2 text-xs">
                <h4 className="font-bold text-slate-900">Предметное ядро урока</h4>
                {draft.subjectContent.keyConcepts.length > 0 && (
                  <p className="text-slate-700">
                    <strong className="text-slate-900">Понятия: </strong>
                    {draft.subjectContent.keyConcepts.join(', ')}
                  </p>
                )}
                {draft.subjectContent.keyPersonalities.length > 0 && (
                  <p className="text-slate-700">
                    <strong className="text-slate-900">Персоналии: </strong>
                    {draft.subjectContent.keyPersonalities.join('; ')}
                  </p>
                )}
                {draft.subjectContent.keyDates.length > 0 && (
                  <div>
                    <strong className="text-slate-900">Ключевые вехи / даты:</strong>
                    <ul className="list-disc pl-4 mt-0.5 text-slate-700 space-y-0.5">
                      {draft.subjectContent.keyDates.map((d, idx) => (
                        <li key={`map-d-${idx}`}>{d}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {draft.subjectContent.lessonPlanOutline.length > 0 && (
                  <div>
                    <strong className="text-slate-900">План изучения содержания:</strong>
                    <ul className="list-disc pl-4 mt-0.5 text-slate-700 space-y-0.5">
                      {draft.subjectContent.lessonPlanOutline.map((p, idx) => (
                        <li key={`map-plan-${idx}`}>{p}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {draft.subjectContent.validatorNotes.length > 0 && (
                  <div>
                    <strong className="text-slate-900">Методические предупреждения:</strong>
                    <ul className="list-disc pl-4 mt-0.5 text-slate-600 space-y-0.5">
                      {draft.subjectContent.validatorNotes.map((n, idx) => (
                        <li key={`map-vn-${idx}`}>{n}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* Section 3: Main FGOS Technological Map Table */}
        <section className="space-y-3">
          <h3 className="text-base font-bold text-slate-900">
            3. Структура и ход урока (технологическая карта по ФГОС)
          </h3>
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-amber-50/90 border-b border-slate-200 text-slate-900">
                  <th className="p-3 font-bold w-[17%]">Этап, цель и время</th>
                  <th className="p-3 font-bold w-[23%]">Деятельность учителя</th>
                  <th className="p-3 font-bold w-[23%]">Деятельность обучающихся</th>
                  <th className="p-3 font-bold w-[16%]">Методы и формы</th>
                  <th className="p-3 font-bold w-[21%]">Формируемые УУД и результат</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {draft.stages.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-6 text-center text-slate-400">
                      Этапы урока ещё не добавлены (перейдите на шаг 4 «Контент»).
                    </td>
                  </tr>
                ) : (
                  draft.stages.map((stage) => (
                    <tr key={stage.id} className="align-top bg-white">
                      <td className="p-3">
                        <div className="font-bold text-slate-900">{stage.title}</div>
                        {stage.stageGoal && (
                          <div className="text-[11px] text-slate-500 mt-1 leading-snug">
                            Цель: {stage.stageGoal}
                          </div>
                        )}
                        <div className="font-mono text-amber-700 font-semibold mt-1 tabular-nums">
                          {stage.durationMinutes} мин
                        </div>
                      </td>
                      <td className="p-3 text-slate-700 leading-relaxed">{stage.teacherActivity}</td>
                      <td className="p-3 text-slate-700 leading-relaxed">{stage.studentActivity}</td>
                      <td className="p-3 text-slate-700">
                        <div className="font-semibold text-slate-900">{stage.methodUsed}</div>
                        <div className="text-slate-500 mt-1">{stage.workForm}</div>
                      </td>
                      <td className="p-3 text-slate-700 leading-relaxed space-y-1">
                        <div>{stage.uudFormed}</div>
                        {stage.expectedOutcome && (
                          <div className="text-slate-500 italic">Итог: {stage.expectedOutcome}</div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Section 4: Didactics, Rubric, Reflection & Homework Summary */}
        <section className="space-y-4 pt-2 border-t border-slate-200">
          <h3 className="text-base font-bold text-slate-900">
            4. Дидактическое сопровождение, оценивание и рефлексия
          </h3>

          {draft.materials.worksheetTasks.length > 0 && (
            <div className="space-y-2.5">
              <h4 className="text-xs font-bold text-slate-700">Задания рабочего листа</h4>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {draft.materials.worksheetTasks.map((t) => (
                  <div key={t.id} className="rounded-xl border border-slate-200/90 p-3.5 text-xs space-y-1.5">
                    <div className="text-[11px] font-semibold text-amber-700">{t.level}</div>
                    <div className="font-bold text-slate-900">{t.title}</div>
                    <p className="text-slate-600 leading-relaxed">{t.instruction}</p>
                    {t.sourceMaterial?.trim() && (
                      <p className="text-[11px] text-slate-700 bg-slate-50 border border-slate-200/80 rounded-lg p-2 leading-relaxed">
                        <strong className="text-slate-900">Материал: </strong>
                        {t.sourceMaterial}
                      </p>
                    )}
                    {t.studentResponseFormat?.trim() && (
                      <p className="text-[11px] text-slate-500">
                        <strong className="text-slate-700">Формат ответа: </strong>
                        {t.studentResponseFormat}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {draft.materials.criteria.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-slate-700 tabular-nums">
                Критерии оценивания (максимум {maxPoints} б.)
              </h4>
              <p className="text-xs text-slate-600 tabular-nums">
                {gradeScale.map((b) => `${b.grade}: ${b.minPoints}–${b.maxPoints} б.`).join(' · ')}
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="rounded-xl border border-slate-200 p-4 space-y-1.5">
              <h4 className="font-bold text-slate-900">
                Рефлексия: {draft.materials.reflection.techniqueName}
              </h4>
              <p className="text-slate-500">{draft.materials.reflection.format}</p>
              <ul className="list-disc pl-4 text-slate-700 space-y-1 pt-1">
                {draft.materials.reflection.prompts.map((pr, idx) => (
                  <li key={`ref-p-${idx}`}>{pr}</li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-slate-200 p-4 space-y-2">
              <h4 className="font-bold text-slate-900">Дифференцированное домашнее задание</h4>
              <p className="text-slate-700 leading-relaxed">
                <strong className="text-slate-900">Базовое: </strong>
                {draft.materials.homeworkBasic || '—'}
              </p>
              <p className="text-slate-700 leading-relaxed">
                <strong className="text-slate-900">Творческое: </strong>
                {draft.materials.homeworkCreative || '—'}
              </p>
            </div>
          </div>

          {draft.fgosExtras.methodologicalSummary && (
            <div className="rounded-xl bg-amber-50/50 border border-amber-200/80 p-4 text-xs sm:text-sm text-slate-700 leading-relaxed">
              <span className="font-bold text-slate-900">Методическое заключение: </span>
              {draft.fgosExtras.methodologicalSummary}
            </div>
          )}
        </section>
      </article>

      {/* Post-Lesson Reflection Card (feeds Reflective Practice & Candidate Aura Memory) */}
      {onSavePostReflection && (
        <section
          aria-labelledby="post-reflection-heading"
          className="no-print bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.03)] p-5 sm:p-6 space-y-4"
        >
          <div>
            <h3 id="post-reflection-heading" className="text-base font-bold text-slate-900">
              Пост-урочная рефлексия педагога (после проведения урока)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Зафиксируйте, что сработало и что изменить в следующий раз — запись сохранится в базе практики, а ключевой вывод попадёт в кандидаты памяти Ауры для вашего подтверждения.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <textarea
              rows={2}
              value={reflWorked}
              onChange={(e) => setReflWorked(e.target.value)}
              placeholder="Что сработало особенно хорошо..."
              className="rounded-xl border border-slate-200 px-3 py-2 text-slate-800 focus:border-amber-400 focus:outline-none"
            />
            <input
              type="text"
              value={reflTiming}
              onChange={(e) => setReflTiming(e.target.value)}
              placeholder="Отклонение по хронометражу (например: +4 мин на обсуждение документа)"
              className="rounded-xl border border-slate-200 px-3 py-2 text-slate-800 focus:border-amber-400 focus:outline-none"
            />
            <textarea
              rows={2}
              value={reflDifficulties}
              onChange={(e) => setReflDifficulties(e.target.value)}
              placeholder="Где возникли затруднения у учеников..."
              className="rounded-xl border border-slate-200 px-3 py-2 text-slate-800 focus:border-amber-400 focus:outline-none"
            />
            <textarea
              rows={2}
              value={reflNextTime}
              onChange={(e) => setReflNextTime(e.target.value)}
              placeholder="Что изменю в следующий раз (станет кандидатом в долговременную память Ауры)..."
              className="rounded-xl border border-slate-200 px-3 py-2 text-slate-800 focus:border-amber-400 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            {reflSaved ? (
              <span className="text-xs font-semibold text-emerald-700 flex items-center gap-1">
                <CheckCircle2 className="w-4 h-4" />
                Рефлексия сохранена в базе практики и добавлена в кандидаты памяти Ауры.
              </span>
            ) : (
              <span className="text-[11px] text-slate-400">
                Просмотр всех записей доступен в окне «Профиль и база».
              </span>
            )}
            <button
              type="button"
              disabled={!reflWorked.trim() && !reflNextTime.trim() && !reflDifficulties.trim()}
              onClick={() => {
                const parsedActual = Number(reflTiming.match(/\d+/)?.[0]);
                const planned = draft.parameters.durationMinutes || 45;
                onSavePostReflection({
                  lessonTopic: draft.parameters.topic || 'Без темы',
                  subject: draft.subject || '',
                  grade: draft.parameters.grade || '',
                  conductedAt: new Date().toISOString().slice(0, 10),
                  whatWorked: reflWorked.trim(),
                  difficulties: reflDifficulties.trim(),
                  unexpectedQuestions: reflTiming.trim(),
                  nextTimeChanges: reflNextTime.trim(),
                  actualMinutes: Number.isFinite(parsedActual) && parsedActual > 0 ? parsedActual : planned,
                  plannedMinutes: planned,
                });
                setReflWorked('');
                setReflTiming('');
                setReflDifficulties('');
                setReflNextTime('');
                setReflSaved(true);
                setTimeout(() => setReflSaved(false), 3500);
              }}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold disabled:opacity-40 cursor-pointer"
            >
              Сохранить рефлексию
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
