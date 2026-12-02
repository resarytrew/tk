import { PEDAGOGICAL_TECHNOLOGIES } from '../data/catalogs';
import { getPrimaryTechnologyById } from '../data/pedagogicalModels';
import type {
  AuraExpertModeId,
  ClassroomProfile,
  CoDesignPhase,
  LessonDraft,
  MemoryObservation,
  PedagogicalFinding,
  StepId,
  TeacherProfile,
} from '../types/lesson';
import {
  computeAlignmentMatrix,
  computeHonestTimingReport,
  ensureLearningActivities,
  ensureNormalizedOutcomes,
  resolveBranchBaseActivityId,
} from '../domain/lessonGraph';
import { formatActiveCoDesignDecisionsForAura } from '../domain/coDesignJournal';
import { evaluateQualityPassport } from '../domain/qualityPassport';
import { isExpertReviewStale } from './lessonLogic';

/**
 * Generous lossless digest limit so complete technological maps (including graph,
 * evidence register, extended UbD, and confirmed Aura memory) are never silently cut.
 */
export const MAX_AURA_CONTEXT_DIGEST_CHARS = 72000;

export interface StepAwareAuraContext {
  lessonId: string;
  revisionId: number;
  currentStep: StepId;
  expertMode?: AuraExpertModeId;
  coDesignPhase?: CoDesignPhase;
  subject: string;
  agent: LessonDraft['agent'];
  primaryTechnologyId: LessonDraft['primaryTechnologyId'];
  primaryTechnologyName: string;
  primaryTechnologyStages: string[];
  technologies: string[];
  technologyIds: string[];
  parameters: LessonDraft['parameters'];
  concept: LessonDraft['concept'];
  lockedFields: string[];
  stepDigest: string;
}

function clampField(text: string | undefined, maxLen: number): string {
  const clean = (text ?? '').trim();
  if (!clean) return '';
  return clean.length > maxLen ? `${clean.slice(0, maxLen)}…` : clean;
}

/**
 * Clarification #6: Strictly filters Aura's long-term memory so ONLY teacher-confirmed
 * observations matching the current scope (global / subject / classroom / technology)
 * are injected, ALWAYS carrying provenance, confirmation date, and scope.
 */
export function selectConfirmedMemoryForContext(
  teacherProfile: TeacherProfile | null | undefined,
  draft: LessonDraft
): MemoryObservation[] {
  if (!teacherProfile?.observations?.length) return [];
  const subjectScope = `subject:${(draft.subject ?? '').toLowerCase()}`;
  const techScope = `technology:${draft.primaryTechnologyId}`;
  const classScope = draft.classroomProfileId ? `classroom:${draft.classroomProfileId}` : '';

  return teacherProfile.observations.filter((obs) => {
    if (obs.status !== 'confirmed') return false;
    const sc = (obs.scope || 'global').toLowerCase();
    return (
      sc === 'global' ||
      sc === subjectScope ||
      sc === techScope ||
      (classScope && sc === classScope)
    );
  });
}

export function buildStepAwareAuraContext(
  draft: LessonDraft,
  currentStep: StepId,
  activeFindings: PedagogicalFinding[] = [],
  expertMode?: AuraExpertModeId,
  extras?: {
    teacherProfile?: TeacherProfile | null;
    classroomProfile?: ClassroomProfile | null;
    coDesignPhase?: CoDesignPhase;
  }
): StepAwareAuraContext {
  const primaryTech = getPrimaryTechnologyById(draft.primaryTechnologyId);
  const supportingTechs = (draft.technologies ?? []).map((id) => {
    const found = PEDAGOGICAL_TECHNOLOGIES.find((t) => t.id === id);
    return found ? { name: found.name, description: found.description } : { name: id, description: '' };
  });

  const sections: string[] = [];

  // 0. Confirmed Teacher Profile & Anonymized Classroom Profile (Memory Tiers 1 & 2)
  if (extras?.teacherProfile) {
    const tp = extras.teacherProfile;
    const confirmedObs = selectConfirmedMemoryForContext(tp, draft);
    const tpLines = [
      `[Цифровой педагогический профиль (подтверждённая память)]:`,
      `Опыт: ${tp.experienceYears || 'не указан'} | Специализация: ${tp.specialization || 'не указана'} | Приоритет: ${tp.pedagogicalPriority || '—'}`,
      tp.authorPreferences.length > 0 ? `Авторские предпочтения: ${tp.authorPreferences.join(', ')}` : '',
      tp.developmentGoals.length > 0 ? `Зоны развития: ${tp.developmentGoals.join('; ')}` : '',
      confirmedObs.length > 0
        ? `Подтверждённые наблюдения (${confirmedObs.length}):\n${confirmedObs
            .map(
              (o) =>
                `  - [${o.tier} | область: ${o.scope} | источник: ${o.provenance} | дата: ${(o.confirmedAt ?? o.createdAt).slice(0, 10)}] ${o.statement}`
            )
            .join('\n')}`
        : '',
    ].filter(Boolean);
    sections.push(tpLines.join('\n'));
  }

  if (extras?.classroomProfile) {
    const cp = extras.classroomProfile;
    sections.push(
      `[Обезличенный профиль класса (${cp.label}, ${cp.grade} кл.)]: темп=${cp.pace}, уровень чтения источников=${cp.readingSourcesLevel}, динамика групп: ${cp.groupDynamics || '—'}, образовательные потребности: ${cp.educationalNeeds || '—'}`
    );
  }

  // 1. Passport, Normative Alignment & Step 2 Preliminary Content Scope
  const passportLines = [
    `ID урока: ${draft.id} (ревизия #${draft.revisionId ?? 1})`,
    `Предмет: ${draft.subject || 'не выбран'} | Класс: ${draft.parameters.grade || '—'} (${draft.parameters.fgosLevel}) | Длительность: ${draft.parameters.durationMinutes} мин | Уровень: ${draft.parameters.level === 'advanced' ? 'Продвинутый' : 'Базовый'}`,
    `Тема урока: ${draft.parameters.topic || 'не указана'} | УМК: ${draft.parameters.umk || 'не указан'}`,
    `Экзамены/инклюзия: ФИПИ=${draft.parameters.includeFipi ? 'да' : 'нет'}, ВПР=${draft.parameters.includeVpr ? 'да' : 'нет'}, инклюзия=${
      draft.parameters.inclusiveClass ? `да (${draft.parameters.inclusiveNotes || 'без уточнений'})` : 'нет'
    }`,
    `Сверхзадача: ${draft.parameters.superObjective?.trim() || 'не сформулирована'}`,
    (draft.lockedFields?.length ?? 0) > 0
      ? `ЗАБЛОКИРОВАННЫЕ АВТОРСКИЕ ПОЛЯ (не перезаписывать): ${draft.lockedFields!.join(', ')}`
      : '',
  ].filter(Boolean);
  sections.push(`[Паспорт и параметры урока]:\n${passportLines.join('\n')}`);

  if (draft.parameters.normativeAlignment) {
    const na = draft.parameters.normativeAlignment;
    sections.push(
      `[Нормативная сверка]: ${na.documentVersion} (${na.schoolYear}) | ФОП класс: ${na.fopGrade} | Статус совпадения класса: ${na.gradeMatchStatus}${
        na.teacherGradeContext ? ` (контекст учителя: ${na.teacherGradeContext})` : ''
      }\nРаздел ФРП: ${na.frpSection}\nФИПИ: ${na.fipiCodes.join('; ') || '—'} | ВПР: ${na.vprTasks.join('; ') || '—'}`
    );
  }

  if (draft.parameters.contentScope) {
    const cs = draft.parameters.contentScope;
    sections.push(
      `[Границы содержания (Шаг 2)]:\nВключаем понятия: ${cs.includedConcepts.join(', ') || '—'}\nВключаем даты/факты: ${cs.includedFactsOrDates.join('; ') || '—'}\nВключаем персоналии: ${cs.includedPersonalities.join('; ') || '—'}\nОсознанно выносим за рамки 45 мин: ${cs.excludedOutOfScope.join('; ') || '—'}`
    );
  }

  if (draft.parameters.textbookParagraph?.trim()) {
    sections.push(`[Параграф учебника]: ${clampField(draft.parameters.textbookParagraph, 20000)}`);
  }
  if (draft.parameters.workProgramRequirements?.trim()) {
    sections.push(`[ФРП]: ${clampField(draft.parameters.workProgramRequirements, 10000)}`);
  }
  if (draft.parameters.valueOrientations?.trim()) {
    sections.push(`[Ценностные ориентиры]: ${clampField(draft.parameters.valueOrientations, 3000)}`);
  }

  // 2. Technologies
  sections.push(
    `[Ведущая технология]: ${primaryTech.name}\n[Дополнительные технологии]: ${
      supportingTechs.map((t) => t.name).join(', ') || 'нет'
    }`
  );

  // 3. Goals, Priority Outcomes, Concept & Extended Backward Design (Step 3)
  const outcomes = ensureNormalizedOutcomes(draft);
  const g = draft.goals;
  sections.push(
    `[Цели и планируемые результаты ФГОС]:\nГлавная цель: ${g.mainGoal || '—'}\nЗадачи: обр.=${g.educationalTask || '—'} | разв.=${g.developmentalTask || '—'} | восп.=${g.upbringingTask || '—'}\nПроблемный вопрос: ${draft.concept.problemQuestion || '—'} | Большая идея: ${draft.concept.bigIdea || '—'}\nПриоритетные и планируемые результаты (${outcomes.length}):\n${outcomes
      .map((o) => `  - ${o.id} [${o.category}${o.isPriority ? ', ПРИОРИТЕТ' : ''}]: ${o.text}`)
      .join('\n') || '  не заполнены'}`
  );

  if (
    draft.entryDiagnostic?.prompt ||
    (draft.learningEvidences?.length ?? 0) > 0 ||
    (draft.formativeCheckpoints?.length ?? 0) > 0
  ) {
    sections.push(
      `[Расширенный обратный дизайн (Шаг 3)]:\n` +
        `Входная диагностика: ${draft.entryDiagnostic?.prompt || '—'} (${draft.entryDiagnostic?.minutes ?? 0} мин)\n` +
        `Доказательства обучения (${draft.learningEvidences?.length ?? 0}): ${(draft.learningEvidences ?? [])
          .map((e) => `${e.id} [${e.outcomeIds.join(',')}]: ${e.productTitle} (${e.cognitiveAction})`)
          .join(' | ') || '—'}\n` +
        `Точки формирующего оценивания (${draft.formativeCheckpoints?.length ?? 0}): ${(draft.formativeCheckpoints ?? [])
          .map((cp) => `${cp.id}: ${cp.checkMethod} (триггер: ${cp.adjustmentTrigger})`)
          .join(' | ') || '—'}`
    );
  }

  // 4. Subject Core & Fragment-Verified Evidence Register
  const sc = draft.subjectContent;
  if (sc.keyConcepts.length > 0 || sc.lessonPlanOutline.length > 0 || (sc.evidenceRecords?.length ?? 0) > 0) {
    sections.push(
      `[Предметное ядро урока]:\nПонятия: ${sc.keyConcepts.join(', ') || '—'}\nПерсоналии: ${sc.keyPersonalities.join('; ') || '—'}\nДаты/факты: ${sc.keyDates.join('; ') || '—'}\nПлан: ${sc.lessonPlanOutline.join(' | ') || '—'}${
        (sc.evidenceRecords?.length ?? 0) > 0
          ? `\nРеестр доказательств (${sc.evidenceRecords!.length}):\n${sc.evidenceRecords!
              .map(
                (e) =>
                  `  - [${e.verificationStatus}, фрагмент=${e.matchedFragmentVerified ? 'подтверждён' : 'НЕ подтверждён'}] ${e.claim} (Источник: ${e.sourceAttribution})`
              )
              .join('\n')}`
          : ''
      }`
    );
  }

  // 5. Class Organization, Stages, LearningActivities & Adaptive Branches
  if (draft.classOrganization) {
    sections.push(
      `[Единая модель организации класса]: групп=${draft.classOrganization.groupCount}, роли=[${draft.classOrganization.roles.join(', ')}], формат=${draft.classOrganization.primaryWorkForm}`
    );
  }

  if (activeFindings.length > 0) {
    sections.push(
      `[Педагогические находки]: ${activeFindings.map((f) => `${f.name} (${f.stageHint})`).join('; ')}`
    );
  }

  const stagesById = new Map((draft.stages ?? []).map((s) => [s.id, s]));

  if (draft.stages.length > 0) {
    const timing = computeHonestTimingReport(draft);
    const activities = ensureLearningActivities(draft);
    sections.push(
      `[Текущий поэтапный план урока (${draft.stages.length} эт., активности=${timing.activitiesMinutes}/${timing.targetMinutes} мин, перегрузка=${timing.overloadMinutes} мин)]:\n` +
        draft.stages
          .map((s, i) => {
            const stageActs = activities.filter((a) => a.stageId === s.id);
            const actsSummary =
              stageActs.length > 0
                ? `\n     Активности: ${stageActs
                    .map(
                      (a) =>
                        `[${a.id} | ${a.branchType} | ${a.minutes} мин | R:${a.outcomeIds.join(',') || '—'}] ${a.title}`
                    )
                    .join('; ')}`
                : '';
            return `  ${i + 1}) [${s.id}] ${s.title} (${s.durationMinutes} мин) | ${s.methodUsed} | ${s.workForm}\n     Учитель: ${s.teacherActivity}\n     Ученики: ${s.studentActivity}\n     УУД: ${s.uudFormed}${actsSummary}`;
          })
          .join('\n')
    );
  }

  if ((draft.adaptiveBranches?.length ?? 0) > 0) {
    sections.push(
      `[Адаптивные ветви сценария (по стабильным ID)]:\n${draft.adaptiveBranches!
        .map((b) => {
          const baseId = resolveBranchBaseActivityId(b) ?? '—';
          const alt = (b.alternativeActivityIds ?? []).join(',') || '—';
          const par = (b.parallelActivityIds ?? []).join(',') || '—';
          const stageLabel = b.targetStageId
            ? `${b.targetStageId} (${stagesById.get(b.targetStageId)?.title ?? 'этап'})`
            : '—';
          return `  - [${b.id} | режим=${b.branchMode} | ось=${b.differentiationAxis} | триггер=${b.triggerCondition} | этап=${stageLabel} | база=${baseId} | альт=${alt} | парал=${par}]: ${b.adaptationPlan}`;
        })
        .join('\n')}`
    );
  }

  // 6. Materials, 3-Axis Sources & 0-Point Criteria
  const m = draft.materials;
  if (m.criteria.length > 0 || m.worksheetTasks.length > 0 || m.advancedMaterials.length > 0) {
    sections.push(
      `[Критерии оценивания (0..max) и Материалы]:\n` +
        `Критерии (${m.criteria.length}):\n${m.criteria
          .map(
            (c) =>
              `  - ${c.id} ${c.criterion} [продукт: ${c.assessedProduct || '—'}, связи: ${(c.outcomeIds ?? []).join(',') || '—'}] (до ${c.maxPoints} б.): Выс=${c.levelHigh} | Баз=${c.levelMedium} | Нач=${c.levelLow} | 0 б.=${c.levelZero || 'НЕ ЗАДАН'}`
          )
          .join('\n')}\n` +
        `Задания рабочего листа (${m.worksheetTasks.length}):\n${m.worksheetTasks
          .map(
            (t, idx) =>
              `  ${idx + 1}. [${t.id} | ${t.level} | activityId=${t.activityId ?? '—'} | sourceId=${t.sourceId ?? '—'}] ${t.title}${
                t.sourceRecord
                  ? ` [Источник: ${t.sourceRecord.materialType}/${t.sourceRecord.verificationStatus}/${t.sourceRecord.allowedUsage} — ${t.sourceRecord.attribution}]`
                  : ''
              }: ${t.instruction}`
          )
          .join('\n')}\n` +
        `Групповой кейс: ${m.groupActivityTitle || '—'} — ${m.groupActivityDescription || '—'}\n` +
        `Доп. инструменты (${m.advancedMaterials.length}): ${m.advancedMaterials
          .map((a) => {
            const stageRef = a.targetStageId
              ? `${a.targetStageId}: «${stagesById.get(a.targetStageId)?.title ?? 'этап'}»`
              : 'без привязки к этапу';
            return `${a.title} [${
              a.integrationMode === 'in_lesson'
                ? `в уроке (${stageRef}): ${a.estimatedMinutes ?? 8} мин`
                : 'банк вне 45 мин'
            }]`;
          })
          .join('; ') || 'нет'}\n` +
        `Домашнее задание: базовое=${m.homeworkBasic || '—'} | творческое=${m.homeworkCreative || '—'}\n` +
        `Рефлексия: ${m.reflection?.techniqueName || '—'} (${m.reflection?.format || '—'}) — вопросы: ${(m.reflection?.prompts ?? []).join(' | ') || '—'}`
    );
  }

  // 7. FRESH Stage-by-Stage Expert Reviews ONLY (P0 fix: excludes stale reviews!)
  const freshReviews = Object.values(draft.expertReviews ?? {}).filter(
    (r) => Boolean(r && !isExpertReviewStale(draft, r.target))
  );
  if (freshReviews.length > 0) {
    sections.push(
      `[Актуальные согласованные решения поэтапной экспертизы (${freshReviews.length})]:\n${freshReviews
        .map((r) => `  - ${r!.target}: вердикт=${r!.verdict}, решение=${r!.teacherDecision} — ${r!.summary}`)
        .join('\n')}`
    );
  }

  // 7b. CoDesignSession structured decision journal (resolved live by stable IDs)
  const coDesignLines = formatActiveCoDesignDecisionsForAura(draft);
  if (coDesignLines.length > 0) {
    sections.push(
      `[Журнал решений CoDesignSession (${coDesignLines.length})]:\n${coDesignLines
        .map((line) => `  - ${line}`)
        .join('\n')}`
    );
  }

  // 8. Quality Passport L1–L4 & Alignment Matrix summary
  const passport = evaluateQualityPassport(draft);
  const matrix = computeAlignmentMatrix(draft);
  const unaligned = matrix.filter((r) => r.isPriority && r.linkStatus !== 'aligned_by_id');
  sections.push(
    `[Результаты технической проверки карты и Паспорт качества L1–L4: ${passport.overallLabel} | Неполных связей приоритетов: ${unaligned.length}]:\n` +
      passport.allItems
        .filter((i) => i.status === 'critical' || i.status === 'warn')
        .map((i) => `  - [${i.level}/${i.status.toUpperCase()}] ${i.title}: ${i.summary}`)
        .join('\n')
  );

  const rawDigest = sections.join('\n\n');
  return {
    lessonId: draft.id,
    revisionId: draft.revisionId ?? 1,
    currentStep,
    expertMode,
    coDesignPhase: extras?.coDesignPhase,
    subject: draft.subject,
    agent: draft.agent,
    primaryTechnologyId: draft.primaryTechnologyId,
    primaryTechnologyName: primaryTech.name,
    primaryTechnologyStages: primaryTech.canonicalStages.map((s) => s.title),
    technologies: supportingTechs.map((t) => t.name),
    technologyIds: draft.technologies ?? [],
    parameters: draft.parameters,
    concept: draft.concept,
    lockedFields: draft.lockedFields ?? [],
    stepDigest: clampField(rawDigest, MAX_AURA_CONTEXT_DIGEST_CHARS),
  };
}
