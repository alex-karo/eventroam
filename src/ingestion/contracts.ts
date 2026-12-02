import type { HomeScope } from "@/catalog/domain/vocabulary";
import type { Targets } from "./roles/general/contracts";
import type { CollectionOutput } from "./roles/research/contracts";
import type { PlanDiagnostics } from "./stage";
import type { RoleExecution } from "./roles/invoke";
import type { FrozenCorpus } from "./evidence/contracts";
import type {
  PreparedProposals,
  AcceptedProposals,
  SpecialistOutputs,
} from "./proposals";
import type { ReadyCatalogPlan } from "./catalog-plan";
import type { StageResult } from "./stage";
import {
  emptyLocationExecution,
  type LocationExecution,
  type GenerateLocation,
} from "./roles/location/agent";
import type { GeocodingClient } from "./tools/geocode/contracts";
import type { applyCatalogItem } from "@/catalog/write/apply-operation";
import type { ResearchContext } from "./research/context";
import type { InputDuplicateMatch } from "./research/input-duplicate";
import {
  emptyEditorExecution,
  type EditorExecution,
} from "./roles/editor/execution";
import type Database from "better-sqlite3";
import type { DuckDBStore } from "@mastra/duckdb";
import type { WorkflowStorage } from "./runtime/workflow-storage";
import type { CatalogOperation } from "@/catalog/operations/operation";
import type { ResearchBudget, ResearchLimits } from "./runtime/budget";
import type { ResearchConfig } from "./runtime/config";
import type { readPage } from "./tools/read-page/read";
import type { searchWeb } from "./tools/search-web/search";
import type {
  ReadPageResult,
  SourceReadMetadata,
} from "./tools/read-page/contracts";
import type { SearchWebResult } from "./tools/search-web/contracts";
import type {
  ResearchError,
  ResearchQuestion,
  ResearchStatus,
} from "./research/contracts";

export type CatalogResearchInput = {
  mode: "add" | "refresh";
  homeScope?: HomeScope;
  scope?: import("./scope").ScopeRequest;
  effectiveScope?: import("./scope").NormalizedScope;
  input?: string;
  eventId?: string;
  actor: string;
  initiatedBy?: string;
  dryRun?: boolean;
  republish?: boolean;
  limits?: Partial<ResearchLimits>;
};

export const INGESTION_REPORT_VERSION = 9;

type ReportModelResponse = { text?: string | null; object: unknown } | null;

export type CatalogResearchResult = {
  schemaVersion: typeof INGESTION_REPORT_VERSION;
  homeScope: HomeScope;
  input?: string;
  scope: import("./scope").ScopeLabel;
  effectiveScope: import("./scope").NormalizedScope;
  scopeResults: {
    targets: Record<
      "previousEdition" | "currentOrNextEdition",
      {
        status:
          "not_requested" | "not_run" | "resolved" | "absent" | "unresolved";
        editionKey?: string;
      }
    >;
    fields: {
      path: string;
      required: boolean;
      collection: { sourceIds: string[]; blocker: string | null } | null;
      interpretation: "verified" | "unfinished" | "not_run";
      explanation?: string;
    }[];
    roles: Record<
      "tickets" | "classification" | "links" | "location",
      {
        status: RoleExecution["status"] | LocationExecution["status"];
        skipReason?: string;
      }
    >;
  };
  currentDate: string | null;
  limits: ResearchLimits;
  /** Assigned by the host when an ingestion attempt starts. */
  runId?: string;
  mode: CatalogResearchInput["mode"];
  outcome:
    "created" | "updated" | "published" | "unchanged" | "skipped" | "failed";
  eventId?: string;
  researchStatus: ResearchStatus;
  /** A successful skip based on the request and saved catalog, without source reads. */
  inputDuplicate?: InputDuplicateMatch;
  /** Final model output before normalization. */
  modelResponse: ReportModelResponse;
  classificationResponse: ReportModelResponse;
  editorResponse: ReportModelResponse;
  editorStatus: EditorExecution["status"];
  repairs?: import("./repairs").RepairRecord[];
  editorPromptVersion: string;
  operations: CatalogOperation[];
  receipts: { id: string; version: number; changed: boolean }[];
  references: Record<string, string>;
  changes: {
    subject: string;
    field: string;
    oldValue: unknown;
    newValue: unknown;
    explanations: string[];
  }[];
  sources: {
    attemptedUrl: string;
    finalUrl: string;
    retrievedAt: string;
    outcome: ReadPageResult["status"];
    reason?: string;
  }[];
  sourceSummaries: { url: string; information: string }[];
  errors: ResearchError[];
  unresolved: ResearchQuestion[];
  eventNameMismatch: {
    eventId: string;
    storedName: string;
    observedName: string;
  } | null;
  budget: ReturnType<ResearchBudget["snapshot"]>;
  locationResponse: ReportModelResponse;
  locationStatus: LocationExecution["status"];
  locationPromptVersion: string;
  locationModelVersion: string;
  geocoding: {
    observations: LocationExecution["observations"];
    points: LocationExecution["points"];
  };
  traceId?: string;
  modelVersion: string;
  reasoningEffort?: Exclude<
    ResearchConfig["reasoningEffort"],
    undefined
  > | null;
  promptVersion: string;
  durationMs: number;
};

export type ResearchDependencies = {
  generateRole?: import("./roles/invoke").GenerateRole;
  generateRoles?: Partial<
    Record<import("./roles/invoke").Role, import("./roles/invoke").GenerateRole>
  >;
  /** Host-only queue identity; never read from workflow form input. */
  jobId?: string;
  client: Database.Database;
  /**
   * undefined: the attempt opens and closes its own store when diagnostics are enabled.
   * null: disable observability without opening another store.
   * A supplied store is shared; the caller owns its lifetime.
   */
  observabilityStore?: DuckDBStore | null;
  /** Injected workflow storage is owned by the caller. */
  workflowStorage?: WorkflowStorage;
  /** Link native observations to the eval experiment. */
  experimentId?: string;
  config?: ResearchConfig;
  /** Freeze the domain date in reproducible evaluations. */
  todayUtc?: string;
  /** Replay recorded source evidence in evaluations. */
  readSource?: import("./roles/reader/agent").ReadSource;
  generateLocation?: GenerateLocation;
  geocodingClient?: GeocodingClient;
  readPage?: typeof readPage;
  searchWeb?: typeof searchWeb;
};
/** Serializable research accumulated by native Mastra workflow state. */
export type IngestionData = {
  context: ResearchContext | null;
  reads: SourceReadMetadata[];
  discovery: SearchWebResult[];
  research: RoleExecution<CollectionOutput>;
  general: RoleExecution<import("./roles/general/contracts").GeneralOutput>;
  specialists: Partial<Record<keyof SpecialistOutputs, RoleExecution>>;
  corpus: FrozenCorpus | null;
  prepared: StageResult<PreparedProposals> | null;
  editor: EditorExecution;
  location: LocationExecution;
  researchValidation: StageResult<Targets & PlanDiagnostics> | null;
  editorValidation: StageResult<AcceptedProposals> | null;
  catalogPreparation: StageResult<ReadyCatalogPlan> | null;
  outcome: CatalogResearchResult["outcome"] | null;
  applied: ReturnType<typeof applyCatalogItem> | null;
  errors: ResearchError[];
  unresolved: ResearchQuestion[];
  report: CatalogResearchResult | null;
};

export function createIngestionData(): IngestionData {
  return {
    context: null,
    reads: [],
    discovery: [],
    research: {
      status: "not_run",
      errors: [],
      modelResponse: null,
      model: "",
      promptVersion: "",
      durationMs: 0,
    },
    general: {
      status: "not_run",
      errors: [],
      modelResponse: null,
      model: "",
      promptVersion: "",
      durationMs: 0,
    },
    specialists: {},
    corpus: null,
    prepared: null,
    editor: emptyEditorExecution(),
    location: emptyLocationExecution(),
    researchValidation: null,
    editorValidation: null,
    catalogPreparation: null,
    outcome: null,
    applied: null,
    errors: [],
    unresolved: [],
    report: null,
  };
}
