import type {
  ChatMessage,
  ClassroomProfile,
  LessonCycle,
  LessonDraft,
  PedagogicalFinding,
  PostLessonReflection,
  TeacherProfile,
} from '../types/lesson';
import { migrateLessonDraft } from '../domain/lessonMigration';
import { synchronizeDerivedFields } from '../domain/lessonMutations';

export const IDB_NAME = 'tehkarta_ai_workspace_db';
export const IDB_SCHEMA_VERSION = 2;

export const LEGACY_DRAFT_KEY = 'tehkarta_draft_v3';
export const LEGACY_LIBRARY_KEY = 'tehkarta_library_v1';
export const LEGACY_FINDINGS_KEY = 'tehkarta_custom_findings_v1';
const MIGRATION_FLAG_KEY = 'tehkarta_idb_migrated_v2';

export interface WorkspaceBackupPayload {
  schemaVersion: number;
  exportedAt: string;
  app: 'tehkarta-ai';
  teacherProfile: TeacherProfile;
  classroomProfiles: ClassroomProfile[];
  lessons: LessonDraft[];
  lessonChats: Record<string, ChatMessage[]>;
  postReflections: PostLessonReflection[];
  lessonCycles: LessonCycle[];
  customFindings: PedagogicalFinding[];
}

export interface StorageQuotaInfo {
  supported: boolean;
  usageBytes: number;
  quotaBytes: number;
  usagePercent: number;
  isNearLimit: boolean;
  label: string;
}

export function createDefaultTeacherProfile(): TeacherProfile {
  return {
    name: 'Педагог-автор',
    experienceYears: '',
    specialization: '',
    pedagogicalPriority: 'Самостоятельность мышления и осмысленная практика',
    teachingEnvironment: 'Общеобразовательный класс',
    authorPreferences: [],
    developmentGoals: [],
    collaborationMode: 'co_design',
    challengeLevel: 'mentor',
    observations: [],
    updatedAt: new Date().toISOString(),
  };
}

function hasIndexedDb(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openWorkspaceDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!hasIndexedDb()) {
      reject(new Error('IndexedDB недоступна в текущем окружении.'));
      return;
    }
    const request = window.indexedDB.open(IDB_NAME, IDB_SCHEMA_VERSION);
    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      const stores = [
        'lessons',
        'lessonChats',
        'classroomProfiles',
        'postReflections',
        'lessonCycles',
        'meta',
      ];
      for (const name of stores) {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name);
        }
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Не удалось открыть базу IndexedDB.'));
  });
}

async function idbPut(storeName: string, key: string, value: unknown): Promise<void> {
  const db = await openWorkspaceDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value, key);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error(`Ошибка записи в ${storeName}`));
    };
  });
}

async function idbGet<T>(storeName: string, key: string): Promise<T | null> {
  const db = await openWorkspaceDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => {
      db.close();
      resolve((req.result as T) ?? null);
    };
    req.onerror = () => {
      db.close();
      reject(req.error ?? new Error(`Ошибка чтения из ${storeName}`));
    };
  });
}

async function idbGetAllEntries<T>(storeName: string): Promise<Record<string, T>> {
  const db = await openWorkspaceDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const result: Record<string, T> = {};
    const cursorReq = store.openCursor();
    cursorReq.onsuccess = (ev) => {
      const cursor = (ev.target as IDBRequest<IDBCursorWithValue | null>).result;
      if (cursor) {
        result[String(cursor.key)] = cursor.value as T;
        cursor.continue();
      } else {
        db.close();
        resolve(result);
      }
    };
    cursorReq.onerror = () => {
      db.close();
      reject(cursorReq.error ?? new Error(`Ошибка чтения курсора ${storeName}`));
    };
  });
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  const db = await openWorkspaceDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error(`Ошибка удаления из ${storeName}`));
    };
  });
}

/**
 * Monitors browser storage quota via StorageManager API.
 */
export async function getStorageQuotaEstimate(): Promise<StorageQuotaInfo> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return {
      supported: false,
      usageBytes: 0,
      quotaBytes: 0,
      usagePercent: 0,
      isNearLimit: false,
      label: 'Мониторинг квоты недоступен в этом браузере',
    };
  }
  try {
    const est = await navigator.storage.estimate();
    const usage = est.usage ?? 0;
    const quota = est.quota ?? 1;
    const pct = Math.min(100, Math.round((usage / Math.max(1, quota)) * 100));
    const usageMb = (usage / (1024 * 1024)).toFixed(1);
    const quotaMb = (quota / (1024 * 1024)).toFixed(0);
    return {
      supported: true,
      usageBytes: usage,
      quotaBytes: quota,
      usagePercent: pct,
      isNearLimit: pct >= 80,
      label: `${usageMb} МБ из ${quotaMb} МБ (${pct}%)`,
    };
  } catch {
    return {
      supported: false,
      usageBytes: 0,
      quotaBytes: 0,
      usagePercent: 0,
      isNearLimit: false,
      label: 'Не удалось оценить квоту хранилища',
    };
  }
}

/**
 * One-time idempotent migration from legacy localStorage keys into IndexedDB v2.
 */
export async function migrateLegacyLocalStorageToIdb(): Promise<{
  migrated: boolean;
  lessonsCount: number;
}> {
  if (!hasIndexedDb() || typeof window === 'undefined') {
    return { migrated: false, lessonsCount: 0 };
  }
  try {
    const alreadyMigrated = await idbGet<boolean>('meta', MIGRATION_FLAG_KEY);
    if (alreadyMigrated) return { migrated: false, lessonsCount: 0 };

    let lessonsCount = 0;
    const rawDraft = window.localStorage.getItem(LEGACY_DRAFT_KEY);
    if (rawDraft) {
      try {
        const parsed = migrateLessonDraft(JSON.parse(rawDraft)).draft;
        await idbPut('lessons', parsed.id, parsed);
        await idbPut('meta', 'activeLessonId', parsed.id);
        lessonsCount += 1;
      } catch {
        // Ignore malformed legacy draft
      }
    }

    const rawLib = window.localStorage.getItem(LEGACY_LIBRARY_KEY);
    if (rawLib) {
      try {
        const parsed = JSON.parse(rawLib);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            const norm = migrateLessonDraft(item).draft;
            await idbPut('lessons', norm.id, norm);
            lessonsCount += 1;
          }
        }
      } catch {
        // Ignore malformed library
      }
    }

    const rawFindings = window.localStorage.getItem(LEGACY_FINDINGS_KEY);
    if (rawFindings) {
      try {
        const parsed = JSON.parse(rawFindings);
        if (Array.isArray(parsed)) {
          await idbPut('meta', 'customFindings', parsed);
        }
      } catch {
        // Ignore malformed findings
      }
    }

    await idbPut('meta', MIGRATION_FLAG_KEY, true);
    return { migrated: true, lessonsCount };
  } catch {
    return { migrated: false, lessonsCount: 0 };
  }
}

// --- High-level Workspace Persistence Operations ---

export async function saveLessonToIdb(draft: LessonDraft): Promise<void> {
  if (!hasIndexedDb()) return;
  const canonical = synchronizeDerivedFields(draft);
  await idbPut('lessons', canonical.id, canonical);
  await idbPut('meta', 'activeLessonId', canonical.id);
}

export async function deleteLessonFromIdb(lessonId: string): Promise<void> {
  if (!hasIndexedDb()) return;
  await idbDelete('lessons', lessonId);
  await idbDelete('lessonChats', lessonId);
}

export async function loadAllLessonsFromIdb(): Promise<LessonDraft[]> {
  if (!hasIndexedDb()) return [];
  const entries = await idbGetAllEntries<LessonDraft>('lessons');
  return Object.values(entries)
    .map((d) => migrateLessonDraft(d).draft)
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

export async function loadActiveLessonIdFromIdb(): Promise<string | null> {
  if (!hasIndexedDb()) return null;
  return idbGet<string>('meta', 'activeLessonId');
}

export async function saveLessonChatToIdb(
  lessonId: string,
  messages: ChatMessage[]
): Promise<void> {
  if (!hasIndexedDb() || !lessonId) return;
  await idbPut('lessonChats', lessonId, messages);
}

export async function loadLessonChatFromIdb(lessonId: string): Promise<ChatMessage[]> {
  if (!hasIndexedDb() || !lessonId) return [];
  const msgs = await idbGet<ChatMessage[]>('lessonChats', lessonId);
  return Array.isArray(msgs) ? msgs : [];
}

export async function saveTeacherProfileToIdb(profile: TeacherProfile): Promise<void> {
  if (!hasIndexedDb()) return;
  await idbPut('meta', 'teacherProfile', profile);
}

export async function loadTeacherProfileFromIdb(): Promise<TeacherProfile> {
  if (!hasIndexedDb()) return createDefaultTeacherProfile();
  const saved = await idbGet<TeacherProfile>('meta', 'teacherProfile');
  if (!saved || typeof saved !== 'object') return createDefaultTeacherProfile();
  return {
    ...createDefaultTeacherProfile(),
    ...saved,
    authorPreferences: Array.isArray(saved.authorPreferences) ? saved.authorPreferences : [],
    developmentGoals: Array.isArray(saved.developmentGoals) ? saved.developmentGoals : [],
    observations: Array.isArray(saved.observations) ? saved.observations : [],
  };
}

export async function saveClassroomProfilesToIdb(profiles: ClassroomProfile[]): Promise<void> {
  if (!hasIndexedDb()) return;
  await idbPut('meta', 'classroomProfiles', profiles);
}

export async function loadClassroomProfilesFromIdb(): Promise<ClassroomProfile[]> {
  if (!hasIndexedDb()) return [];
  const saved = await idbGet<ClassroomProfile[]>('meta', 'classroomProfiles');
  return Array.isArray(saved) ? saved : [];
}

export async function savePostReflectionsToIdb(
  reflections: PostLessonReflection[]
): Promise<void> {
  if (!hasIndexedDb()) return;
  await idbPut('meta', 'postReflections', reflections);
}

export async function loadPostReflectionsFromIdb(): Promise<PostLessonReflection[]> {
  if (!hasIndexedDb()) return [];
  const saved = await idbGet<PostLessonReflection[]>('meta', 'postReflections');
  return Array.isArray(saved) ? saved : [];
}

export async function saveLessonCyclesToIdb(cycles: LessonCycle[]): Promise<void> {
  if (!hasIndexedDb()) return;
  await idbPut('meta', 'lessonCycles', cycles);
}

export async function loadLessonCyclesFromIdb(): Promise<LessonCycle[]> {
  if (!hasIndexedDb()) return [];
  const saved = await idbGet<LessonCycle[]>('meta', 'lessonCycles');
  return Array.isArray(saved) ? saved : [];
}

export async function saveCustomFindingsToIdb(findings: PedagogicalFinding[]): Promise<void> {
  if (!hasIndexedDb()) return;
  await idbPut('meta', 'customFindings', findings);
}

export async function loadCustomFindingsFromIdb(): Promise<PedagogicalFinding[]> {
  if (!hasIndexedDb()) return [];
  const saved = await idbGet<PedagogicalFinding[]>('meta', 'customFindings');
  return Array.isArray(saved) ? saved : [];
}

/**
 * Pure, testable validator for full JSON workspace backup imports.
 * Strictly rejects corrupted, wrong-app, or future-incompatible schema payloads
 * BEFORE mutating any user data.
 */
export function validateWorkspaceBackupPayload(raw: unknown): {
  ok: boolean;
  payload?: WorkspaceBackupPayload;
  error?: string;
} {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Файл не является корректным JSON-объектом резервной копии.' };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.app !== 'tehkarta-ai') {
    return {
      ok: false,
      error: 'Файл не принадлежит платформе «Техкарта AI» (неверная сигнатура app).',
    };
  }
  const version = Number(obj.schemaVersion);
  if (!Number.isFinite(version) || version < 1 || version > IDB_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Неподдерживаемая версия схемы резервной копии: ${String(obj.schemaVersion)}.`,
    };
  }
  if (!Array.isArray(obj.lessons)) {
    return { ok: false, error: 'В резервной копии отсутствует корректный список уроков.' };
  }

  const normalizedLessons = obj.lessons.map((l) =>
    migrateLessonDraft(l as Partial<LessonDraft>).draft
  );

  const teacherProfile: TeacherProfile =
    obj.teacherProfile && typeof obj.teacherProfile === 'object'
      ? {
          ...createDefaultTeacherProfile(),
          ...(obj.teacherProfile as Partial<TeacherProfile>),
          observations: Array.isArray((obj.teacherProfile as TeacherProfile).observations)
            ? (obj.teacherProfile as TeacherProfile).observations
            : [],
        }
      : createDefaultTeacherProfile();

  const lessonChats: Record<string, ChatMessage[]> = {};
  if (obj.lessonChats && typeof obj.lessonChats === 'object' && !Array.isArray(obj.lessonChats)) {
    for (const [k, v] of Object.entries(obj.lessonChats as Record<string, unknown>)) {
      if (Array.isArray(v)) {
        lessonChats[k] = v as ChatMessage[];
      }
    }
  }

  return {
    ok: true,
    payload: {
      schemaVersion: IDB_SCHEMA_VERSION,
      exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
      app: 'tehkarta-ai',
      teacherProfile,
      classroomProfiles: Array.isArray(obj.classroomProfiles)
        ? (obj.classroomProfiles as ClassroomProfile[])
        : [],
      lessons: normalizedLessons,
      lessonChats,
      postReflections: Array.isArray(obj.postReflections)
        ? (obj.postReflections as PostLessonReflection[])
        : [],
      lessonCycles: Array.isArray(obj.lessonCycles)
        ? (obj.lessonCycles as LessonCycle[])
        : [],
      customFindings: Array.isArray(obj.customFindings)
        ? (obj.customFindings as PedagogicalFinding[])
        : [],
    },
  };
}

export async function exportFullWorkspaceBackup(params: {
  teacherProfile: TeacherProfile;
  classroomProfiles: ClassroomProfile[];
  lessons: LessonDraft[];
  postReflections: PostLessonReflection[];
  lessonCycles: LessonCycle[];
  customFindings: PedagogicalFinding[];
}): Promise<string> {
  const lessonChats: Record<string, ChatMessage[]> = hasIndexedDb()
    ? await idbGetAllEntries<ChatMessage[]>('lessonChats')
    : {};

  const payload: WorkspaceBackupPayload = {
    schemaVersion: IDB_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    app: 'tehkarta-ai',
    teacherProfile: params.teacherProfile,
    classroomProfiles: params.classroomProfiles,
    lessons: params.lessons,
    lessonChats,
    postReflections: params.postReflections,
    lessonCycles: params.lessonCycles,
    customFindings: params.customFindings,
  };

  const filename = `tehkarta_workspace_backup_${new Date().toISOString().slice(0, 10)}.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}

export async function restoreValidatedWorkspaceBackup(
  payload: WorkspaceBackupPayload
): Promise<void> {
  if (!hasIndexedDb()) return;
  await saveTeacherProfileToIdb(payload.teacherProfile);
  await saveClassroomProfilesToIdb(payload.classroomProfiles);
  await savePostReflectionsToIdb(payload.postReflections);
  await saveLessonCyclesToIdb(payload.lessonCycles);
  await saveCustomFindingsToIdb(payload.customFindings);
  for (const lesson of payload.lessons) {
    await idbPut('lessons', lesson.id, lesson);
  }
  for (const [lessonId, msgs] of Object.entries(payload.lessonChats)) {
    await idbPut('lessonChats', lessonId, msgs);
  }
}
