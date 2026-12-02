export type StepId = 1 | 2 | 3 | 4 | 5 | 6;

export type PedagogicalStyleId =
  | 'constructivist'
  | 'classical'
  | 'gamified'
  | 'humanistic';

export type CommunicationToneId =
  | 'supportive'
  | 'academic'
  | 'creative'
  | 'direct';

export type KeyFocusId =
  | 'engagement'
  | 'uud'
  | 'depth'
  | 'practical';

export type CollaborationModeId = 'fast' | 'co_design' | 'expert_review';

export type MentorshipChallengeLevel =
  | 'assistant'
  | 'mentor'
  | 'critical_partner'
  | 'co_researcher';

export type CoDesignPhase =
  | 'diagnose'
  | 'contradictions'
  | 'alternatives'
  | 'rationale'
  | 'align'
  | 'apply'
  | 'reflect';

export type LessonLevel = 'basic' | 'advanced';

export type FgosLevel = 'НОО (1-4)' | 'ООО (5-9)' | 'СОО (10-11)';

export interface AgentConfig {
  style: PedagogicalStyleId;
  tone: CommunicationToneId;
  focus: KeyFocusId;
  credo: string;
  collaborationMode?: CollaborationModeId;
  challengeLevel?: MentorshipChallengeLevel;
}

// --- Normative Verification & Content Scope (Step 2) ---

export interface GroundingCitation {
  title: string;
  url: string;
}

export type NormativeStatus =
  | 'verified_local_db'
  | 'verified_web'
  | 'dialogue_needed'
  | 'teacher_supplied'
  | 'needs_manual_check';

export interface NormativeAlignment {
  status: NormativeStatus;
  standardName: string;
  documentVersion: string;
  schoolYear: string;
  frpSection: string;
  fopGrade: string;
  gradeMatchStatus: 'match' | 'dialogue_needed' | 'unknown';
  teacherGradeContext?: string;
  fipiCodes: string[];
  vprTasks: string[];
  citations: GroundingCitation[];
  notes: string;
  checkedAt: string;
}

export interface ContentScope {
  includedConcepts: string[];
  includedFactsOrDates: string[];
  includedPersonalities: string[];
  excludedOutOfScope: string[];
  scopeNotes: string;
}

export interface LessonParameters {
  grade: string;
  durationMinutes: number;
  topic: string;
  umk: string;
  level: LessonLevel;
  inclusiveClass: boolean;
  inclusiveNotes: string;
  fgosLevel: FgosLevel;
  includeFipi: boolean;
  includeVpr: boolean;
  superObjective: string;
  textbookParagraph: string;
  workProgramRequirements: string;
  valueOrientations: string;
  normativeAlignment?: NormativeAlignment | null;
  contentScope?: ContentScope;
}

// --- Extended Backward Design & Single-Source-of-Truth Graph ---

export type LearningOutcomeCategory =
  | 'subject'
  | 'cognitive_uud'
  | 'regulatory_uud'
  | 'communicative_uud'
  | 'personal';

export interface LearningOutcome {
  id: string;
  category: LearningOutcomeCategory;
  text: string;
  isPriority: boolean;
}

export interface EntryDiagnostic {
  id: string;
  outcomeIds: string[];
  prompt: string;
  expectedSignals: string;
  minutes: number;
  remediationHint: string;
}

export interface LearningEvidence {
  id: string;
  outcomeIds: string[];
  productTitle: string;
  cognitiveAction: string;
  description: string;
}

export interface FormativeCheckpoint {
  id: string;
  stageId?: string;
  activityId?: string;
  outcomeIds: string[];
  checkMethod: string;
  successIndicator: string;
  adjustmentTrigger: string;
}

export type ActivityKind =
  | 'organization'
  | 'instruction'
  | 'diagnostic'
  | 'source_study'
  | 'discussion'
  | 'practice'
  | 'feedback'
  | 'reflection'
  | 'reserve';

export type ActivityBranchType =
  | 'core'
  | 'remedial'
  | 'extension'
  | 'time_compressed'
  | 'alternative'
  | 'parallel';

export interface LearningActivity {
  id: string;
  stageId: string;
  order: number;
  title: string;
  kind: ActivityKind;
  minutes: number;
  teacherAction: string;
  studentCognitiveAction: string;
  workForm: string;
  outcomeIds: string[];
  evidenceIds: string[];
  criterionIds: string[];
  sourceIds: string[];
  resourceIds: string[];
  branchType: ActivityBranchType;
}

export type AdaptiveTriggerCondition =
  | 'struggling'
  | 'fast_finishers'
  | 'time_shortage'
  | 'role_differentiation'
  | 'alternative_path';

export type AdaptiveBranchMode =
  | 'alternative'
  | 'parallel'
  | 'remedial'
  | 'extension'
  | 'time_compression';

export type AdaptiveDifferentiationAxis =
  | 'difficulty'
  | 'pace'
  | 'role'
  | 'alternative_activity'
  | 'time_budget';

export interface AdaptiveBranch {
  id: string;
  branchMode: AdaptiveBranchMode;
  differentiationAxis: AdaptiveDifferentiationAxis;
  triggerCondition: AdaptiveTriggerCondition;
  targetStageId?: string;
  /** Canonical ID of the core LearningActivity being branched or augmented */
  baseActivityId?: string | null;
  /** @deprecated Legacy alias migrated to baseActivityId */
  targetActivityId?: string;
  /** Stable IDs of alternative LearningActivity entities replacing baseActivityId */
  alternativeActivityIds: string[];
  /** Stable IDs of parallel LearningActivity entities executed concurrently */
  parallelActivityIds: string[];
  roleTag?: string;
  adaptationPlan: string;
  preservedOutcomeIds: string[];
}

export interface ClassOrganizationModel {
  groupCount: number;
  roles: string[];
  primaryWorkForm: string;
  notes: string;
}

// --- 3-Axis Source Model & Fragment-Verified Evidence Register ---

export type SourceMaterialType =
  | 'authentic_document'
  | 'adapted_document'
  | 'scholarly_interpretation'
  | 'literary_reconstruction';

export type SourceVerificationStatus =
  | 'supported'
  | 'partially_supported'
  | 'unverified'
  | 'contradicted'
  | 'disputed';

export type SourceAllowedUsage =
  | 'factual_evidence'
  | 'context'
  | 'motivation'
  | 'role_simulation';

export interface SourceRecord {
  id: string;
  title: string;
  materialType: SourceMaterialType;
  verificationStatus: SourceVerificationStatus;
  allowedUsage: SourceAllowedUsage;
  attribution: string;
  excerpt: string;
  url?: string;
}

export interface EvidenceRecord {
  id: string;
  claim: string;
  sourceId: string;
  sourceAttribution: string;
  sourceExcerpt: string;
  pageOrSection?: string;
  url?: string;
  matchedFragmentVerified: boolean;
  verificationStatus: SourceVerificationStatus;
  checkedAt: string;
}

export interface LessonGoals {
  mainGoal: string;
  educationalTask: string;
  developmentalTask: string;
  upbringingTask: string;
  subjectResults: string[];
  cognitiveUud: string[];
  regulatoryUud: string[];
  communicativeUud: string[];
  personalResults: string[];
}

export type PrimaryTechnologyId =
  | 'problem_based_learning_melnikova'
  | 'problem_based_learning_makhmutov'
  | 'research_activity'
  | 'triz_lesson'
  | 'eureka_lesson'
  | 'game_lesson'
  | 'adaptive_lesson'
  | 'modular_lesson'
  | 'practical_lesson'
  | 'galperin_method'
  | 'round_table';

export interface LessonConcept {
  lessonMetaphor: string;
  mainConflict: string;
  problemQuestion: string;
  bigIdea: string;
}

export interface SubjectContent {
  keyConcepts: string[];
  keyPersonalities: string[];
  keyDates: string[];
  lessonPlanOutline: string[];
  validatorNotes: string[];
  groundingSourceMode?: 'teacher_paragraph' | 'web_grounded' | 'mixed';
  groundingCitations?: GroundingCitation[];
  evidenceRecords?: EvidenceRecord[];
}

export interface PedagogicalFinding {
  id: string;
  name: string;
  technologyTag: string;
  stageHint: string;
  description: string;
  applicationCondition: string;
  isCustom?: boolean;
}

export type AdvancedMaterialType =
  | 'role_cards_group'
  | 'debate_scenario'
  | 'case_study'
  | 'quiz'
  | 'triz_system_operator'
  | 'fishbone'
  | 'frayer_model'
  | 'timeline';

export interface AdvancedMaterialSection {
  heading: string;
  items: string[];
}

export interface FrayerQuadrants {
  term: string;
  definition: string;
  characteristics: string[];
  examples: string[];
  nonExamples: string[];
}

export interface FishboneStructure {
  problem: string;
  causes: string[];
  facts: string[];
  openStudentPrompt: string;
  teacherModelConclusion: string;
}

export interface TrizStructure {
  contradiction: string;
  ikr: string;
  resources: string[];
  resolutionPrinciple: string;
}

export interface AdvancedMaterialItem {
  id: string;
  type: AdvancedMaterialType;
  title: string;
  summary: string;
  sections: AdvancedMaterialSection[];
  teacherGuide: string;
  integrationMode?: 'in_lesson' | 'optional_extra';
  /** Stable stage ID (canonical link — survives stage renaming) */
  targetStageId?: string | null;
  /** Optional stable activity ID when bound to a specific LearningActivity */
  targetActivityId?: string | null;
  /** @deprecated Legacy display field migrated to targetStageId */
  targetStageTitle?: string;
  estimatedMinutes?: number;
  studentPromptOnly?: string;
  teacherAnswerKey?: string;
  frayerQuadrants?: FrayerQuadrants;
  fishboneData?: FishboneStructure;
  trizData?: TrizStructure;
}

export interface LessonMethod {
  id: string;
  name: string;
  technologyId: string;
  technologyName: string;
  stageHint: string;
  description: string;
  selected: boolean;
}

export interface LessonStage {
  id: string;
  title: string;
  stageGoal?: string;
  durationMinutes: number;
  methodUsed: string;
  workForm: string;
  teacherActivity: string;
  studentActivity: string;
  uudFormed: string;
  expectedOutcome: string;
  linkedOutcomeIds?: string[];
}

export interface WorksheetTask {
  id: string;
  level: 'Базовый' | 'Повышенный' | 'Инклюзивная адаптация';
  title: string;
  /** Stable ID referencing LearningActivity.id (never array index or title) */
  activityId?: string | null;
  /** Stable ID referencing canonical SourceRecord.id */
  sourceId?: string | null;
  sourceMaterial?: string;
  /** Derived/synced view of canonical SourceRecord for backward-compatible rendering */
  sourceRecord?: SourceRecord;
  instruction: string;
  studentResponseFormat?: string;
  answerHint: string;
  cognitiveAction?: string;
  linkedOutcomeIds?: string[];
  linkedCriterionIds?: string[];
}

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctAnswer: string;
}

export interface GlossaryItem {
  term: string;
  definition: string;
}

export interface AssessmentCriterion {
  id: string;
  criterion: string;
  assessedProduct?: string;
  outcomeIds?: string[];
  evidenceId?: string;
  levelHigh: string;
  levelMedium: string;
  levelLow: string;
  levelZero?: string;
  maxPoints: number;
}

export interface ReflectionPlan {
  techniqueName: string;
  format: string;
  prompts: string[];
  teacherNote: string;
}

export interface DidacticMaterials {
  worksheetTasks: WorksheetTask[];
  groupActivityTitle: string;
  groupActivityDescription: string;
  glossary: GlossaryItem[];
  miniQuiz: QuizQuestion[];
  homeworkBasic: string;
  homeworkCreative: string;
  criteria: AssessmentCriterion[];
  reflection: ReflectionPlan;
  advancedMaterials: AdvancedMaterialItem[];
  sources?: SourceRecord[];
}

export interface FgosCardExtras {
  lessonType: string;
  equipment: string[];
  digitalResources: string[];
  interdisciplinaryLinks: string;
  methodologicalSummary: string;
}

export type PresentationThemeId =
  | 'academic_amber'
  | 'slate_classic'
  | 'forest_editorial'
  | 'dark_focus';

export type SlideLayoutType =
  | 'title'
  | 'objectives'
  | 'content'
  | 'two_column'
  | 'activity_quiz';

export interface SlideImage {
  src: string;
  alt: string;
  caption?: string;
  position: 'right' | 'left';
  fit: 'cover' | 'contain';
}

export type SlideBlockTarget =
  | { kind: 'stageLabel' }
  | { kind: 'title' }
  | { kind: 'subtitle' }
  | { kind: 'callout' }
  | { kind: 'rightColumnTitle' }
  | { kind: 'bullet'; index: number }
  | { kind: 'rightBullet'; index: number }
  | { kind: 'image' };

export interface PresentationSlide {
  id: string;
  layout: SlideLayoutType;
  stageLabel: string;
  title: string;
  subtitle: string;
  bullets: string[];
  rightColumnTitle: string;
  rightColumnBullets: string[];
  callout: string;
  speakerNotes: string;
  image?: SlideImage | null;
}

export interface LessonPresentation {
  theme: PresentationThemeId;
  slides: PresentationSlide[];
}

export interface AiUsageRecord {
  model: string;
  endpoint: string;
  promptTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  timestamp: string;
}

export interface AiUsageSummary {
  requestCount: number;
  promptTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  lastRequest?: AiUsageRecord | null;
}

export type AuraExpertModeId =
  | 'goal_setting'
  | 'subject_expert'
  | 'tech_expert'
  | 'didactics_expert'
  | 'organization_expert';

export type AiAuditVerdict = 'strong' | 'needs_work' | 'critical' | 'insufficient_data';

export interface AiAuditDimension {
  id: string;
  title: string;
  expertMode?: AuraExpertModeId;
  verdict: AiAuditVerdict;
  analysis: string;
  concreteFix: string;
  targetStep: StepId;
}

export interface AiMethodologicalAudit {
  generatedAt: string;
  sourceHash: string;
  overallVerdict: AiAuditVerdict;
  executiveSummary: string;
  strengths: string[];
  criticalRisks: string[];
  dimensions: AiAuditDimension[];
}

export type ExpertReviewTarget =
  | 'parameters'
  | 'goals'
  | 'subjectContent'
  | 'technologies'
  | 'lessonPlan'
  | 'materials'
  | 'assessment';

export type ExpertReviewVerdict =
  | 'approved'
  | 'recommendations'
  | 'contradictions'
  | 'insufficient_data';

export type ExpertReviewFindingStatus =
  | 'ok'
  | 'recommendation'
  | 'contradiction'
  | 'insufficient_data';

export type TeacherReviewDecision = 'pending' | 'accepted' | 'keep_own';

export interface ExpertReviewFinding {
  id: string;
  criterion: string;
  status: ExpertReviewFindingStatus;
  comment: string;
  suggestion?: string;
}

export interface ExpertReviewProposal {
  label: string;
  fieldKey: string;
  value: string;
}

export interface ExpertReview {
  target: ExpertReviewTarget;
  expertMode: AuraExpertModeId;
  sourceHash: string;
  verdict: ExpertReviewVerdict;
  summary: string;
  findings: ExpertReviewFinding[];
  recommendedProposal?: ExpertReviewProposal | null;
  teacherDecision: TeacherReviewDecision;
  reviewedAt: string;
}

export interface DraftSyncMeta {
  stagesSourceHash?: string;
  materialsSourceHash?: string;
  presentationSourceHash?: string;
}

// --- Author Freedom, Patching, Versioning, Rehearsal & Peer Review ---

export interface AuthorOverride {
  id: string;
  checkId: string;
  rationale: string;
  createdAt: string;
}

export interface LessonPatchChange {
  fieldPath: string;
  label: string;
  before: unknown;
  after: unknown;
}

export interface LessonPatchProposal {
  id: string;
  targetLessonId: string;
  baseRevisionId: number;
  summary: string;
  rationale: string;
  changes: LessonPatchChange[];
  createdAt: string;
}

export type CoDesignEntityType =
  | 'lesson'
  | 'parameter'
  | 'outcome'
  | 'stage'
  | 'activity'
  | 'branch'
  | 'worksheet_task'
  | 'criterion'
  | 'source'
  | 'material';

export interface CoDesignEntityRef {
  type: CoDesignEntityType;
  id: string;
}

export type CoDesignDecisionActor = 'teacher' | 'aura' | 'joint';
export type CoDesignDecisionStatus = 'proposed' | 'agreed' | 'superseded' | 'reverted';

export interface CoDesignDecisionEntry {
  id: string;
  timestamp: string;
  phase: CoDesignPhase;
  actor: CoDesignDecisionActor;
  status: CoDesignDecisionStatus;
  summary: string;
  rationale: string;
  entityRefs: CoDesignEntityRef[];
  relatedStageIds: string[];
  relatedActivityIds: string[];
  relatedOutcomeIds: string[];
  patchId?: string;
  revisionBefore?: number;
  revisionAfter?: number;
  contextStep?: StepId;
  expertMode?: AuraExpertModeId;
}

export interface CoDesignSession {
  id: string;
  lessonId: string;
  startedAt: string;
  updatedAt: string;
  currentPhase: CoDesignPhase;
  collaborationMode: CollaborationModeId;
  challengeLevel: MentorshipChallengeLevel;
  decisions: CoDesignDecisionEntry[];
}

export interface LessonVersionSnapshotPayload {
  schemaVersion?: number;
  subject?: string;
  agent?: AgentConfig;
  primaryTechnologyId?: PrimaryTechnologyId;
  technologies?: string[];
  parameters?: LessonParameters;
  concept?: LessonConcept;
  goals?: LessonGoals;
  learningOutcomes?: LearningOutcome[];
  entryDiagnostic?: EntryDiagnostic | null;
  learningEvidences?: LearningEvidence[];
  formativeCheckpoints?: FormativeCheckpoint[];
  learningActivities?: LearningActivity[];
  adaptiveBranches?: AdaptiveBranch[];
  classOrganization?: ClassOrganizationModel;
  sources?: SourceRecord[];
  subjectContent?: SubjectContent;
  selectedFindingIds?: string[];
  methods?: LessonMethod[];
  stages?: LessonStage[];
  materials?: DidacticMaterials;
  presentation?: LessonPresentation;
  fgosExtras?: FgosCardExtras;
  aiAudit?: AiMethodologicalAudit | null;
  expertReviews?: Partial<Record<ExpertReviewTarget, ExpertReview>>;
  syncMeta?: DraftSyncMeta;
  lockedFields?: string[];
  authorOverrides?: AuthorOverride[];
  rehearsal?: LessonRehearsalResult | null;
  reviewAnnotations?: PeerReviewAnnotation[];
  coDesignSession?: CoDesignSession | null;
  classroomProfileId?: string;
  cycleId?: string;
}

export interface LessonVersionSnapshot {
  id: string;
  schemaVersion?: number;
  revisionId: number;
  label: string;
  createdAt: string;
  snapshot: LessonVersionSnapshotPayload;
}

export interface LessonRehearsalScenario {
  id: 'fast_grasp' | 'struggling' | 'alternative_hypothesis' | 'time_shortage';
  title: string;
  studentReaction: string;
  teacherResponse: string;
  guidingQuestions: string[];
  scaffoldOrExtension: string;
}

export interface LessonRehearsalResult {
  generatedAt: string;
  scenarios: LessonRehearsalScenario[];
  commonMisconceptions: string[];
  timingRiskNote: string;
}

export interface PeerReviewAnnotation {
  id: string;
  authorName: string;
  authorRole: 'Методист' | 'Наставник' | 'Коллега' | 'Автор';
  section: string;
  comment: string;
  status: 'open' | 'resolved' | 'author_kept';
  createdAt: string;
}

export interface TechnologyRecommendation {
  recommendedPrimaryId: PrimaryTechnologyId;
  recommendedSupportingIds: string[];
  excludedWithReason: { technologyName: string; reason: string }[];
  rationale: string;
}

export interface LessonDraft {
  id: string;
  schemaVersion?: number;
  revisionId?: number;
  updatedAt: string;
  subject: string;
  agent: AgentConfig;
  primaryTechnologyId: PrimaryTechnologyId;
  technologies: string[];
  parameters: LessonParameters;
  concept: LessonConcept;
  goals: LessonGoals;
  // Extended UbD & Single Source of Truth Graph
  learningOutcomes?: LearningOutcome[];
  entryDiagnostic?: EntryDiagnostic | null;
  learningEvidences?: LearningEvidence[];
  formativeCheckpoints?: FormativeCheckpoint[];
  learningActivities?: LearningActivity[];
  adaptiveBranches?: AdaptiveBranch[];
  classOrganization?: ClassOrganizationModel;
  /** Canonical normalized registry of didactic/historical/scientific sources */
  sources?: SourceRecord[];
  subjectContent: SubjectContent;
  selectedFindingIds: string[];
  methods: LessonMethod[];
  stages: LessonStage[];
  materials: DidacticMaterials;
  presentation: LessonPresentation;
  fgosExtras: FgosCardExtras;
  aiUsage?: AiUsageSummary;
  aiAudit?: AiMethodologicalAudit | null;
  expertReviews?: Partial<Record<ExpertReviewTarget, ExpertReview>>;
  syncMeta?: DraftSyncMeta;
  // Authorship protection, snapshots, co-design journal, rehearsal, workspace links
  lockedFields?: string[];
  authorOverrides?: AuthorOverride[];
  versionHistory?: LessonVersionSnapshot[];
  coDesignSession?: CoDesignSession | null;
  rehearsal?: LessonRehearsalResult | null;
  reviewAnnotations?: PeerReviewAnnotation[];
  classroomProfileId?: string;
  cycleId?: string;
}

// --- Cognitive Partner: Teacher Profile, 4-Tier Confirmed Memory, Classrooms, Cycles, Reflections ---

export type MemoryTier = 'professional' | 'classroom' | 'project' | 'reflective';

export interface MemoryObservation {
  id: string;
  tier: MemoryTier;
  statement: string;
  status: 'candidate' | 'confirmed' | 'rejected';
  provenance: string;
  createdAt: string;
  confirmedAt?: string;
  scope: string; // e.g. "global", "subject:История", "classroom:<id>", "technology:problem_based_learning_makhmutov"
}

export interface TeacherProfile {
  name: string;
  experienceYears: string;
  specialization: string;
  pedagogicalPriority: string;
  teachingEnvironment: string;
  authorPreferences: string[];
  developmentGoals: string[];
  collaborationMode: CollaborationModeId;
  challengeLevel: MentorshipChallengeLevel;
  observations: MemoryObservation[];
  updatedAt: string;
}

export interface ClassroomProfile {
  id: string;
  label: string;
  grade: string;
  pace: 'slow' | 'medium' | 'fast';
  readingSourcesLevel: 'basic' | 'intermediate' | 'advanced';
  groupDynamics: string;
  educationalNeeds: string;
  updatedAt: string;
}

export interface PostLessonReflection {
  id: string;
  lessonId: string;
  lessonTopic: string;
  subject: string;
  grade: string;
  conductedAt: string;
  whatWorked: string;
  difficulties: string;
  unexpectedQuestions: string;
  nextTimeChanges: string;
  actualMinutes: number;
  plannedMinutes: number;
}

export interface LessonCycle {
  id: string;
  title: string;
  subject: string;
  grade: string;
  targetBigOutcome: string;
  priorSkills: string[];
  lessonIds: string[];
  notes: string;
  updatedAt: string;
}

export interface CoDesignAlternative {
  id: string;
  title: string;
  questionOrFocus: string;
  rationale: string;
}

export interface ChatMessage {
  id: string;
  role: 'assistant' | 'user';
  content: string;
  timestamp: string;
  stepContext?: StepId;
  expertMode?: AuraExpertModeId;
  coDesignPhase?: CoDesignPhase;
  alternatives?: CoDesignAlternative[];
  patchProposal?: LessonPatchProposal | null;
  patchAppliedStatus?: 'pending' | 'applied' | 'rejected';
}

export interface StepValidationResult {
  isValid: boolean;
  errors: string[];
}
