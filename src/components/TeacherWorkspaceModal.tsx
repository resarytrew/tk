import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Database,
  Download,
  History,
  Layers,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type {
  ClassroomProfile,
  CollaborationModeId,
  LessonCycle,
  LessonDraft,
  MemoryObservation,
  MentorshipChallengeLevel,
  PostLessonReflection,
  TeacherProfile,
} from '../types/lesson';
import {
  getStorageQuotaEstimate,
  type StorageQuotaInfo,
  validateWorkspaceBackupPayload,
  type WorkspaceBackupPayload,
} from '../utils/indexedDbStorage';

type WorkspaceTab = 'profile' | 'classes' | 'cycles' | 'storage';

interface TeacherWorkspaceModalProps {
  isOpen: boolean;
  onClose: () => void;
  teacherProfile: TeacherProfile;
  classroomProfiles: ClassroomProfile[];
  lessonCycles: LessonCycle[];
  postReflections: PostLessonReflection[];
  currentDraft: LessonDraft;
  savedLessonsCount: number;
  onUpdateTeacherProfile: (next: TeacherProfile) => void;
  onUpdateClassroomProfiles: (next: ClassroomProfile[]) => void;
  onUpdateLessonCycles: (next: LessonCycle[]) => void;
  onExportBackup: () => Promise<void>;
  onImportBackup: (payload: WorkspaceBackupPayload) => Promise<void>;
  onCreateSnapshot: (label: string) => void;
  onRollbackSnapshot: (snapshotId: string) => void;
}

const COLLABORATION_MODE_OPTIONS: { id: CollaborationModeId; label: string; desc: string }[] = [
  { id: 'fast', label: 'Быстрый черновик', desc: 'Максимум готовых блоков за минимум шагов' },
  { id: 'co_design', label: 'Совместное проектирование', desc: 'Диалог, альтернативы и пошаговые патчи' },
  { id: 'expert_review', label: 'Методическая экспертиза', desc: 'Критический разбор, верификация и репетиция' },
];

const CHALLENGE_LEVEL_OPTIONS: { id: MentorshipChallengeLevel; label: string }[] = [
  { id: 'assistant', label: 'Помощник' },
  { id: 'mentor', label: 'Наставник' },
  { id: 'critical_partner', label: 'Критический партнёр' },
  { id: 'co_researcher', label: 'Соисследователь' },
];

type RuleScopeChoice = 'global' | 'subject' | 'classroom' | 'technology';

const SCOPE_LABELS: Record<RuleScopeChoice, string> = {
  global: 'Все уроки',
  subject: 'Предмет',
  classroom: 'Класс',
  technology: 'Технология',
};

function formatObservationScope(scope: string): string {
  if (scope === 'global') return 'Все уроки';
  if (scope.startsWith('subject:')) return `Предмет (${scope.slice(8)})`;
  if (scope.startsWith('classroom:')) return `Класс (${scope.slice(10)})`;
  if (scope.startsWith('technology:')) return `Технология (${scope.slice(11)})`;
  return scope;
}

export function TeacherWorkspaceModal({
  isOpen,
  onClose,
  teacherProfile,
  classroomProfiles,
  lessonCycles,
  postReflections,
  currentDraft,
  savedLessonsCount,
  onUpdateTeacherProfile,
  onUpdateClassroomProfiles,
  onUpdateLessonCycles,
  onExportBackup,
  onImportBackup,
  onCreateSnapshot,
  onRollbackSnapshot,
}: TeacherWorkspaceModalProps) {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('profile');
  const [quota, setQuota] = useState<StorageQuotaInfo | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // New explicit memory observation form
  const [newRuleText, setNewRuleText] = useState('');
  const [newRuleScope, setNewRuleScope] = useState<RuleScopeChoice>('global');

  // New classroom profile form
  const [newClassLabel, setNewClassLabel] = useState('');
  const [newClassGrade, setNewClassGrade] = useState(currentDraft.parameters.grade || '8');
  const [newClassPace, setNewClassPace] = useState<ClassroomProfile['pace']>('medium');
  const [newClassReading, setNewClassReading] =
    useState<ClassroomProfile['readingSourcesLevel']>('intermediate');
  const [newClassNotes, setNewClassNotes] = useState('');
  const [newClassInclusive, setNewClassInclusive] = useState('');

  // New lesson cycle form
  const [newCycleTitle, setNewCycleTitle] = useState('');
  const [newCycleSubject, setNewCycleSubject] = useState(currentDraft.subject || 'История');
  const [newCycleGrade, setNewCycleGrade] = useState(currentDraft.parameters.grade || '8');
  const [newCycleSummary, setNewCycleSummary] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    getStorageQuotaEstimate().then(setQuota).catch(() => {});
  }, [isOpen, activeTab]);

  if (!isOpen) return null;

  const observations = teacherProfile.observations ?? [];
  const candidateObservations = observations.filter((o) => o.status === 'candidate');
  const versionHistory = currentDraft.versionHistory ?? [];

  const handleObservationStatus = (
    id: string,
    status: MemoryObservation['status']
  ) => {
    const now = new Date().toISOString();
    const next = observations.map((obs) =>
      obs.id === id
        ? { ...obs, status, confirmedAt: status === 'confirmed' ? now : obs.confirmedAt }
        : obs
    );
    onUpdateTeacherProfile({
      ...teacherProfile,
      observations: next,
      updatedAt: now,
    });
  };

  const handleDeleteObservation = (id: string) => {
    onUpdateTeacherProfile({
      ...teacherProfile,
      observations: observations.filter((o) => o.id !== id),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleAddExplicitObservation = () => {
    const statement = newRuleText.trim();
    if (!statement) return;
    const now = new Date().toISOString();
    const formattedScope =
      newRuleScope === 'subject' && currentDraft.subject
        ? `subject:${currentDraft.subject}`
        : newRuleScope === 'technology'
        ? `technology:${currentDraft.primaryTechnologyId}`
        : newRuleScope;
    const nextObs: MemoryObservation = {
      id: `obs-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tier: newRuleScope === 'classroom' ? 'classroom' : 'professional',
      statement,
      provenance: 'Задано педагогом вручную',
      createdAt: now,
      confirmedAt: now,
      scope: formattedScope,
      status: 'confirmed',
    };
    onUpdateTeacherProfile({
      ...teacherProfile,
      observations: [nextObs, ...observations],
      updatedAt: now,
    });
    setNewRuleText('');
  };

  const handleAddClassroom = () => {
    const label = newClassLabel.trim();
    if (!label) return;
    const item: ClassroomProfile = {
      id: `cls-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label,
      grade: newClassGrade.trim() || '8',
      pace: newClassPace,
      readingSourcesLevel: newClassReading,
      groupDynamics: newClassNotes.trim(),
      educationalNeeds: newClassInclusive.trim(),
      updatedAt: new Date().toISOString(),
    };
    onUpdateClassroomProfiles([item, ...classroomProfiles]);
    setNewClassLabel('');
    setNewClassNotes('');
    setNewClassInclusive('');
  };

  const handleAddCycle = () => {
    const title = newCycleTitle.trim();
    if (!title) return;
    const item: LessonCycle = {
      id: `cyc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      subject: newCycleSubject.trim() || currentDraft.subject || 'Общий',
      grade: newCycleGrade.trim() || currentDraft.parameters.grade || '8',
      targetBigOutcome: newCycleSummary.trim(),
      priorSkills: [],
      lessonIds: [currentDraft.id],
      notes: newCycleSummary.trim(),
      updatedAt: new Date().toISOString(),
    };
    onUpdateLessonCycles([item, ...lessonCycles]);
    setNewCycleTitle('');
    setNewCycleSummary('');
  };

  const handleImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setImportError(null);
    setImportSuccess(null);
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const result = validateWorkspaceBackupPayload(parsed);
      if (!result.ok || !result.payload) {
        setImportError(result.error || 'Некорректный файл резервной копии.');
        return;
      }
      await onImportBackup(result.payload);
      setImportSuccess(
        `Восстановлено: ${result.payload.lessons.length} карт, ${result.payload.classroomProfiles.length} профилей классов, ${result.payload.postReflections.length} рефлексий.`
      );
    } catch {
      setImportError('Не удалось прочитать JSON-файл. Проверьте целостность архива.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="workspace-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
    >
      <div className="w-full max-w-4xl max-h-[88vh] bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 sm:px-6 py-4 border-b border-slate-200 bg-[#F8F9FB]">
          <div>
            <h2 id="workspace-modal-title" className="text-base sm:text-lg font-bold text-slate-900">
              Профиль педагога, память Ауры и база практики
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Все данные хранятся локально в IndexedDB браузера. Обезличенные профили классов, подтверждённая память и версионирование.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть окно профиля"
            className="w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 px-5 sm:px-6 py-2.5 border-b border-slate-200 bg-white">
          {(
            [
              {
                id: 'profile',
                label: 'Профиль и память Ауры',
                icon: UserCheck,
                badge: candidateObservations.length > 0 ? candidateObservations.length : undefined,
              },
              {
                id: 'classes',
                label: 'Профили классов',
                icon: Users,
                badge: classroomProfiles.length || undefined,
              },
              {
                id: 'cycles',
                label: 'Циклы и практика',
                icon: Layers,
                badge: postReflections.length || undefined,
              },
              {
                id: 'storage',
                label: 'Хранилище и версии',
                icon: Database,
                badge: versionHistory.length || undefined,
              },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-amber-100 text-amber-900 border border-amber-300'
                    : 'text-slate-600 hover:bg-slate-100 border border-transparent'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
                {t.badge !== undefined && (
                  <span className="px-1.5 py-0.2 rounded bg-white/80 text-[10px] font-bold text-slate-700 tabular-nums border border-slate-200">
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
          {/* TAB 1: TEACHER PROFILE & CONFIRMED AURA MEMORY */}
          {activeTab === 'profile' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Имя / обращение
                  </label>
                  <input
                    type="text"
                    value={teacherProfile.name}
                    onChange={(e) =>
                      onUpdateTeacherProfile({
                        ...teacherProfile,
                        name: e.target.value,
                        updatedAt: new Date().toISOString(),
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Стаж и специализация
                  </label>
                  <input
                    type="text"
                    value={teacherProfile.specialization}
                    onChange={(e) =>
                      onUpdateTeacherProfile({
                        ...teacherProfile,
                        specialization: e.target.value,
                        updatedAt: new Date().toISOString(),
                      })
                    }
                    placeholder="Например: учитель истории, 12 лет, 5–11 классы"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Педагогический приоритет
                  </label>
                  <input
                    type="text"
                    value={teacherProfile.pedagogicalPriority}
                    onChange={(e) =>
                      onUpdateTeacherProfile({
                        ...teacherProfile,
                        pedagogicalPriority: e.target.value,
                        updatedAt: new Date().toISOString(),
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                <div>
                  <div className="text-xs font-bold text-slate-800 mb-2">
                    Режим работы с Аурой по умолчанию
                  </div>
                  <div className="space-y-1.5">
                    {COLLABORATION_MODE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          onUpdateTeacherProfile({
                            ...teacherProfile,
                            collaborationMode: opt.id,
                            updatedAt: new Date().toISOString(),
                          })
                        }
                        className={`w-full text-left px-3 py-2 rounded-xl border text-xs transition-colors cursor-pointer ${
                          teacherProfile.collaborationMode === opt.id
                            ? 'border-amber-400 bg-amber-50/70 text-slate-900'
                            : 'border-slate-200 hover:border-amber-300 text-slate-700'
                        }`}
                      >
                        <div className="font-semibold">{opt.label}</div>
                        <div className="text-[11px] text-slate-500">{opt.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-bold text-slate-800 mb-2">
                    Уровень методического вызова Ауры
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {CHALLENGE_LEVEL_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          onUpdateTeacherProfile({
                            ...teacherProfile,
                            challengeLevel: opt.id,
                            updatedAt: new Date().toISOString(),
                          })
                        }
                        className={`px-3 py-2.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                          teacherProfile.challengeLevel === opt.id
                            ? 'border-amber-400 bg-amber-50/70 text-amber-900'
                            : 'border-slate-200 hover:border-amber-300 text-slate-700'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Confirmed Long-Term Aura Memory */}
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-600" />
                      Долговременная память Ауры (только подтверждённые наблюдения)
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Аура опирается в промптах ТОЛЬКО на наблюдения со статусом «Подтверждено» с указанием происхождения, даты и области.
                    </p>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={newRuleText}
                    onChange={(e) => setNewRuleText(e.target.value)}
                    placeholder="Добавить авторское правило для Ауры (например: не включать более 1 группового задания в 45 мин)"
                    className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-amber-400 focus:outline-none"
                  />
                  <select
                    value={newRuleScope}
                    onChange={(e) => setNewRuleScope(e.target.value as MemoryObservationScope)}
                    className="rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-medium text-slate-700 bg-white"
                  >
                    <option value="global">Все уроки</option>
                    <option value="subject">Предмет ({currentDraft.subject || 'текущий'})</option>
                    <option value="classroom">Класс</option>
                    <option value="technology">Технология</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleAddExplicitObservation}
                    disabled={!newRuleText.trim()}
                    className="inline-flex items-center justify-center gap-1 px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-900 text-xs font-bold disabled:opacity-50 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Добавить правило
                  </button>
                </div>

                {observations.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                    Подтверждённых наблюдений пока нет. Добавьте правило выше или сохраните пост-урочную рефлексию на Шаге 6.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {observations.map((obs) => (
                      <div
                        key={obs.id}
                        className={`rounded-xl border p-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          obs.status === 'confirmed'
                            ? 'border-emerald-200 bg-emerald-50/40'
                            : obs.status === 'candidate'
                            ? 'border-amber-300 bg-amber-50/50'
                            : 'border-slate-200 bg-slate-50/60 opacity-75'
                        }`}
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="font-semibold text-slate-900 leading-snug">
                            {obs.statement}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                            <span>{obs.provenance}</span>
                            <span>·</span>
                            <span className="tabular-nums">{obs.createdAt.slice(0, 10)}</span>
                            <span>·</span>
                            <span>Область: {formatObservationScope(obs.scope)}</span>
                            <span>·</span>
                            <span
                              className={`font-semibold ${
                                obs.status === 'confirmed'
                                  ? 'text-emerald-700'
                                  : obs.status === 'candidate'
                                  ? 'text-amber-800'
                                  : 'text-slate-500'
                              }`}
                            >
                              {obs.status === 'confirmed'
                                ? 'Подтверждено'
                                : obs.status === 'candidate'
                                ? 'Ожидает подтверждения'
                                : 'Отклонено'}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {obs.status !== 'confirmed' && (
                            <button
                              type="button"
                              onClick={() => handleObservationStatus(obs.id, 'confirmed')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                              Подтвердить
                            </button>
                          )}
                          {obs.status !== 'rejected' && (
                            <button
                              type="button"
                              onClick={() => handleObservationStatus(obs.id, 'rejected')}
                              className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-semibold cursor-pointer"
                            >
                              Отклонить
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteObservation(obs.id)}
                            aria-label="Удалить наблюдение"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: ANONYMIZED CLASSROOM PROFILES */}
          {activeTab === 'classes' && (
            <div className="space-y-5">
              <div className="rounded-xl border border-amber-200/80 bg-amber-50/40 p-3.5 text-xs text-amber-900">
                Используйте только обезличенные профили классов (например, «8А — высокий темп, сильная дискуссия»). Не вводите ФИО, телефоны или личные данные учеников.
              </div>

              <div className="rounded-xl border border-slate-200 p-4 space-y-3 bg-slate-50/40">
                <div className="text-xs font-bold text-slate-900">Новый профиль класса</div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <input
                    type="text"
                    value={newClassLabel}
                    onChange={(e) => setNewClassLabel(e.target.value)}
                    placeholder="Метка класса (напр. 8Б — разный темп)"
                    className="sm:col-span-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
                  />
                  <input
                    type="text"
                    value={newClassGrade}
                    onChange={(e) => setNewClassGrade(e.target.value)}
                    placeholder="Класс (8)"
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
                  />
                  <select
                    value={newClassPace}
                    onChange={(e) =>
                      setNewClassPace(e.target.value as ClassroomProfile['pace'])
                    }
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800"
                  >
                    <option value="slow">Темп класса: невысокий</option>
                    <option value="medium">Темп класса: средний</option>
                    <option value="fast">Темп класса: высокий</option>
                  </select>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <select
                    value={newClassReading}
                    onChange={(e) =>
                      setNewClassReading(
                        e.target.value as ClassroomProfile['readingSourcesLevel']
                      )
                    }
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800"
                  >
                    <option value="basic">Чтение источников: базовый</option>
                    <option value="intermediate">Чтение источников: средний</option>
                    <option value="advanced">Чтение источников: продвинутый</option>
                  </select>
                  <input
                    type="text"
                    value={newClassNotes}
                    onChange={(e) => setNewClassNotes(e.target.value)}
                    placeholder="Сильные стороны и особенности динамики"
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
                  />
                  <input
                    type="text"
                    value={newClassInclusive}
                    onChange={(e) => setNewClassInclusive(e.target.value)}
                    placeholder="Опоры / ОВЗ (обезличенно)"
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddClassroom}
                  disabled={!newClassLabel.trim()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-400 hover:bg-amber-500 text-slate-900 text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Сохранить профиль класса
                </button>
              </div>

              {classroomProfiles.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
                  Профили классов пока не созданы.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {classroomProfiles.map((cls) => (
                    <div
                      key={cls.id}
                      className="rounded-xl border border-slate-200 p-4 bg-white space-y-1.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-bold text-slate-900">{cls.label}</div>
                          <div className="text-[11px] text-slate-500">
                            {cls.grade} класс · Темп:{' '}
                            {cls.pace === 'fast'
                              ? 'высокий'
                              : cls.pace === 'slow'
                              ? 'невысокий'
                              : 'средний'}{' '}
                            · Источники:{' '}
                            {cls.readingSourcesLevel === 'advanced'
                              ? 'продвинутый'
                              : cls.readingSourcesLevel === 'basic'
                              ? 'базовый'
                              : 'средний'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateClassroomProfiles(
                              classroomProfiles.filter((c) => c.id !== cls.id)
                            )
                          }
                          aria-label="Удалить профиль класса"
                          className="p-1 rounded text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {cls.groupDynamics && <p className="text-slate-600">{cls.groupDynamics}</p>}
                      {cls.educationalNeeds && (
                        <p className="text-amber-800 bg-amber-50/70 rounded px-2 py-1">
                          Опоры: {cls.educationalNeeds}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: LESSON CYCLES & REFLECTIVE PRACTICE */}
          {activeTab === 'cycles' && (
            <div className="space-y-6">
              <div className="rounded-xl border border-slate-200 p-4 space-y-3 bg-slate-50/40">
                <div className="text-xs font-bold text-slate-900">
                  Новый тематический цикл (серия уроков)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <input
                    type="text"
                    value={newCycleTitle}
                    onChange={(e) => setNewCycleTitle(e.target.value)}
                    placeholder="Название раздела / цикла"
                    className="sm:col-span-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    value={newCycleSubject}
                    onChange={(e) => setNewCycleSubject(e.target.value)}
                    placeholder="Предмет"
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    value={newCycleGrade}
                    onChange={(e) => setNewCycleGrade(e.target.value)}
                    placeholder="Класс"
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                  />
                </div>
                <input
                  type="text"
                  value={newCycleSummary}
                  onChange={(e) => setNewCycleSummary(e.target.value)}
                  placeholder="Сквозная идея цикла и преемственность уроков"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  onClick={handleAddCycle}
                  disabled={!newCycleTitle.trim()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-400 hover:bg-amber-500 text-slate-900 text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Создать цикл
                </button>
              </div>

              {lessonCycles.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-bold text-slate-700">Тематические циклы</h3>
                  {lessonCycles.map((cyc) => (
                    <div
                      key={cyc.id}
                      className="rounded-xl border border-slate-200 p-3.5 bg-white flex items-start justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="font-bold text-slate-900">
                          {cyc.title}{' '}
                          <span className="font-normal text-slate-500">
                            ({cyc.subject}, {cyc.grade} кл.)
                          </span>
                        </div>
                        {(cyc.targetBigOutcome || cyc.notes) && (
                          <p className="text-slate-600 mt-0.5">
                            {cyc.targetBigOutcome || cyc.notes}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateLessonCycles(lessonCycles.filter((c) => c.id !== cyc.id))
                        }
                        className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                        aria-label="Удалить цикл"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-2.5 pt-2 border-t border-slate-200">
                <h3 className="text-xs font-bold text-slate-700">
                  Личная база пост-урочных рефлексий ({postReflections.length})
                </h3>
                {postReflections.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 p-5 text-center text-xs text-slate-500">
                    Заполните карточку «Пост-урочная рефлексия» в конце Шага 6 после проведения урока — ваши выводы появятся здесь и смогут стать подтверждёнными правилами Ауры.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {postReflections.map((ref) => (
                      <div
                        key={ref.id}
                        className="rounded-xl border border-slate-200 p-3.5 bg-white space-y-1.5 text-xs"
                      >
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span className="font-semibold text-slate-800">
                            {ref.lessonTopic || 'Урок'} · {ref.conductedAt}
                          </span>
                          <span>
                            Хронометраж: {ref.actualMinutes} / {ref.plannedMinutes} мин
                          </span>
                        </div>
                        {ref.whatWorked && (
                          <p className="text-slate-700">
                            <strong className="text-emerald-700">Сработало: </strong>
                            {ref.whatWorked}
                          </p>
                        )}
                        {ref.difficulties && (
                          <p className="text-slate-700">
                            <strong className="text-amber-800">Затруднения: </strong>
                            {ref.difficulties}
                          </p>
                        )}
                        {ref.nextTimeChanges && (
                          <p className="text-slate-700">
                            <strong className="text-slate-900">В следующий раз: </strong>
                            {ref.nextTimeChanges}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: STORAGE, BACKUP & VERSION SNAPSHOTS */}
          {activeTab === 'storage' && (
            <div className="space-y-6">
              {/* Storage Quota + Backup */}
              <div className="rounded-xl border border-slate-200 p-4 space-y-3 bg-slate-50/40">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Локальная база IndexedDB (схема v2)
                    </h3>
                    <p className="text-xs text-slate-500">
                      Сохранённых карт: {savedLessonsCount} · Профилей классов: {classroomProfiles.length} · Рефлексий: {postReflections.length}
                    </p>
                  </div>
                  {quota && (
                    <span
                      className={`text-xs font-mono font-semibold px-2.5 py-1 rounded-lg border ${
                        quota.isNearLimit
                          ? 'bg-rose-50 border-rose-200 text-rose-700'
                          : 'bg-white border-slate-200 text-slate-700'
                      }`}
                    >
                      {quota.label}
                    </span>
                  )}
                </div>

                {quota?.supported && (
                  <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        quota.isNearLimit ? 'bg-rose-500' : 'bg-amber-400'
                      }`}
                      style={{ width: `${Math.max(2, quota.usagePercent)}%` }}
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      onExportBackup().catch(() => {});
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Экспортировать полную резервную копию (.json)
                  </button>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json,.json"
                    onChange={handleImportFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Импортировать копию (.json)
                  </button>
                </div>

                {importError && (
                  <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
                    {importError}
                  </div>
                )}
                {importSuccess && (
                  <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800">
                    {importSuccess}
                  </div>
                )}
              </div>

              {/* Current Lesson Version Snapshots */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                      <History className="w-4 h-4 text-amber-600" />
                      Снимки версий текущей карты (ревизия #{currentDraft.revisionId ?? 1})
                    </h3>
                    <p className="text-xs text-slate-500">
                      Полные снимки нормализованного графа урока (этапы, активности, ветвления, задания, журнал решений Ауры).
                    </p>
                  </div>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={snapshotLabel}
                    onChange={(e) => setSnapshotLabel(e.target.value)}
                    placeholder="Подпись контрольной точки (например: Перед правкой групповой работы)"
                    className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onCreateSnapshot(
                        snapshotLabel.trim() ||
                          `Контрольная точка #${currentDraft.revisionId ?? 1}`
                      );
                      setSnapshotLabel('');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-900 text-xs font-bold cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Создать снимок
                  </button>
                </div>

                {versionHistory.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 p-5 text-center text-xs text-slate-500">
                    Снимки версий создаются автоматически перед применением патчей Ауры и AI-генерациями, либо вручную кнопкой выше.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {versionHistory.map((snap) => (
                      <div
                        key={snap.id}
                        className="rounded-xl border border-slate-200 bg-white px-4 py-3 flex items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <div className="font-semibold text-slate-900">{snap.label}</div>
                          <div className="text-[11px] text-slate-500 tabular-nums">
                            Ревизия #{snap.revisionId} · схема v{snap.schemaVersion} ·{' '}
                            {new Date(snap.createdAt).toLocaleString('ru-RU')}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRollbackSnapshot(snap.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-semibold cursor-pointer shrink-0"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Откатить
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
