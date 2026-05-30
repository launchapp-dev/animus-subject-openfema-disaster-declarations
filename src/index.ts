import { definePlugin, PluginKind, type Subject, type SubjectBackend, type SubjectListParams, type SubjectStatus } from "@launchapp-dev/animus-plugin-sdk";

const NAME = "animus-subject-openfema-disaster-declarations";
const VERSION = "0.1.0";
const SUBJECT_KIND = "openfema.disaster_declaration";
const DEFAULT_API_URL = "https://www.fema.gov/api/open/v2/DisasterDeclarationsSummaries";

interface Config {
  apiUrl: string;
  state?: string;
  declarationType?: string;
  incidentType?: string;
  fyDeclared?: number;
  declaredSince?: string;
  declaredBefore?: string;
  localQuery?: string;
  limit: number;
}

interface DisasterDeclarationRecord {
  femaDeclarationString?: string;
  disasterNumber?: number;
  state?: string;
  declarationType?: string;
  declarationDate?: string;
  fyDeclared?: number;
  incidentType?: string;
  declarationTitle?: string;
  ihProgramDeclared?: boolean;
  iaProgramDeclared?: boolean;
  paProgramDeclared?: boolean;
  hmProgramDeclared?: boolean;
  incidentBeginDate?: string | null;
  incidentEndDate?: string | null;
  disasterCloseoutDate?: string | null;
  tribalRequest?: boolean;
  fipsStateCode?: string;
  fipsCountyCode?: string;
  placeCode?: string;
  designatedArea?: string;
  declarationRequestNumber?: string;
  lastIAFilingDate?: string | null;
  incidentId?: string;
  region?: number;
  designatedIncidentTypes?: string;
  lastRefresh?: string;
  hash?: string;
  id?: string;
}

interface OpenFemaResponse {
  DisasterDeclarationsSummaries?: DisasterDeclarationRecord[];
}

function optionalEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  return raw === "" ? undefined : raw;
}

function normalizeApiUrl(raw: string | undefined, fallback: string): string {
  return (raw ?? fallback).trim().replace(/\/+$/, "") || fallback;
}

function readPositiveInt(raw: string | undefined, fallback: number, max: number): number {
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 1) return fallback;
  return Math.min(value, max);
}

function readNumber(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const value = Number.parseInt(raw, 10);
  return Number.isFinite(value) ? value : undefined;
}

function readConfig(): Config {
  return {
    apiUrl: normalizeApiUrl(optionalEnv("OPENFEMA_DISASTER_DECLARATIONS_API_URL"), DEFAULT_API_URL),
    state: optionalEnv("OPENFEMA_DISASTER_DECLARATIONS_STATE")?.toUpperCase(),
    declarationType: optionalEnv("OPENFEMA_DISASTER_DECLARATIONS_TYPE")?.toUpperCase(),
    incidentType: optionalEnv("OPENFEMA_DISASTER_DECLARATIONS_INCIDENT_TYPE"),
    fyDeclared: readNumber(optionalEnv("OPENFEMA_DISASTER_DECLARATIONS_FY")),
    declaredSince: optionalEnv("OPENFEMA_DISASTER_DECLARATIONS_DECLARED_SINCE"),
    declaredBefore: optionalEnv("OPENFEMA_DISASTER_DECLARATIONS_DECLARED_BEFORE"),
    localQuery: optionalEnv("OPENFEMA_DISASTER_DECLARATIONS_LOCAL_QUERY"),
    limit: readPositiveInt(optionalEnv("OPENFEMA_DISASTER_DECLARATIONS_LIMIT"), 20, 100),
  };
}

function encodePart(value: string): string {
  return encodeURIComponent(value);
}

function decodePart(value: string): string {
  return decodeURIComponent(value);
}

function declarationKey(record: DisasterDeclarationRecord): string {
  const key = record.id?.trim() || [record.femaDeclarationString, record.placeCode].filter(Boolean).join(":");
  if (!key) throw new Error("OpenFEMA declaration record is missing id");
  return key;
}

function openFemaDeclarationSubjectId(record: DisasterDeclarationRecord): string {
  return `${SUBJECT_KIND}:${encodePart(declarationKey(record))}`;
}

function parseOpenFemaDeclarationSubjectId(id: string): string {
  const raw = id.startsWith(`${SUBJECT_KIND}:`) ? id.slice(`${SUBJECT_KIND}:`.length) : id;
  const key = decodePart(raw).trim();
  if (!key) throw new Error(`expected id '${SUBJECT_KIND}:<id>', got '${id}'`);
  return key;
}

function normalized(value: string | undefined, maxLength = 64): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  const slug = trimmed.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug.slice(0, maxLength).replace(/-+$/g, "") || undefined;
}

function timestampFromOpenFema(value: string | null | undefined, fallback = new Date().toISOString()): string {
  const trimmed = value?.trim();
  if (!trimmed) return fallback;
  const date = new Date(trimmed);
  return Number.isNaN(date.getTime()) ? fallback : date.toISOString();
}

function nativeStatus(record: DisasterDeclarationRecord): string {
  return normalized(record.declarationType, 16) ?? "unknown";
}

function statusFromRecord(record: DisasterDeclarationRecord): SubjectStatus {
  if (record.disasterCloseoutDate) return "done";
  if (record.incidentEndDate) return "ready";
  return "in-progress";
}

function priorityFromRecord(record: DisasterDeclarationRecord): number {
  if (record.disasterCloseoutDate) return 4;
  if (!record.incidentEndDate) return 1;
  if (record.iaProgramDeclared || record.ihProgramDeclared) return 1;
  if (record.paProgramDeclared || record.hmProgramDeclared) return 2;
  return 3;
}

function titleFromRecord(record: DisasterDeclarationRecord): string {
  const title = record.declarationTitle?.trim() || record.incidentType?.trim() || "Disaster declaration";
  const area = [record.designatedArea, record.state].filter(Boolean).join(", ");
  return [record.femaDeclarationString ?? `FEMA ${record.disasterNumber ?? ""}`.trim(), title, area ? `for ${area}` : undefined].filter(Boolean).join(" - ");
}

function descriptionFromRecord(record: DisasterDeclarationRecord): string {
  const programs = [
    record.ihProgramDeclared ? "IH" : undefined,
    record.iaProgramDeclared ? "IA" : undefined,
    record.paProgramDeclared ? "PA" : undefined,
    record.hmProgramDeclared ? "HM" : undefined,
  ].filter(Boolean).join(", ");
  const parts = [
    record.incidentType ? `Incident: ${record.incidentType}` : undefined,
    record.declarationDate ? `Declared: ${record.declarationDate.slice(0, 10)}` : undefined,
    programs ? `Programs: ${programs}` : undefined,
    record.tribalRequest ? "Tribal request" : undefined,
  ].filter((value): value is string => Boolean(value));
  return parts.join(". ");
}

function labelsFromRecord(record: DisasterDeclarationRecord): string[] {
  const labels = new Set<string>(["openfema", "fema", "disaster-declaration", `status:${nativeStatus(record)}`]);
  const values: Array<[string, string | number | undefined]> = [
    ["state", record.state],
    ["type", record.declarationType],
    ["incident", record.incidentType],
    ["fy", record.fyDeclared],
    ["region", record.region],
    ["area", record.designatedArea],
  ];
  for (const [prefix, value] of values) {
    const slug = normalized(value === undefined ? undefined : String(value), 48);
    if (slug) labels.add(`${prefix}:${slug}`);
  }
  if (record.ihProgramDeclared) labels.add("program:ih");
  if (record.iaProgramDeclared) labels.add("program:ia");
  if (record.paProgramDeclared) labels.add("program:pa");
  if (record.hmProgramDeclared) labels.add("program:hm");
  if (record.tribalRequest) labels.add("tribal-request");
  return [...labels];
}

function subjectUrl(record: DisasterDeclarationRecord): string {
  return record.disasterNumber ? `https://www.fema.gov/disaster/${record.disasterNumber}` : "https://www.fema.gov/disasters";
}

function subjectFromRecord(record: DisasterDeclarationRecord, fetchedAt = new Date().toISOString()): Subject {
  return {
    id: openFemaDeclarationSubjectId(record),
    kind: SUBJECT_KIND,
    title: titleFromRecord(record),
    description: descriptionFromRecord(record),
    status: statusFromRecord(record),
    created_at: timestampFromOpenFema(record.declarationDate, fetchedAt),
    updated_at: timestampFromOpenFema(record.lastRefresh ?? record.declarationDate, fetchedAt),
    labels: labelsFromRecord(record),
    assignee: "FEMA",
    url: subjectUrl(record),
    native_status: nativeStatus(record),
    priority: priorityFromRecord(record),
    custom: {
      fema_declaration_string: record.femaDeclarationString,
      disaster_number: record.disasterNumber,
      state: record.state,
      declaration_type: record.declarationType,
      declaration_date: record.declarationDate,
      fy_declared: record.fyDeclared,
      incident_type: record.incidentType,
      declaration_title: record.declarationTitle,
      designated_area: record.designatedArea,
      place_code: record.placeCode,
      incident_id: record.incidentId,
      region: record.region,
      ih_program_declared: record.ihProgramDeclared,
      ia_program_declared: record.iaProgramDeclared,
      pa_program_declared: record.paProgramDeclared,
      hm_program_declared: record.hmProgramDeclared,
      incident_begin_date: record.incidentBeginDate,
      incident_end_date: record.incidentEndDate,
      disaster_closeout_date: record.disasterCloseoutDate,
      tribal_request: record.tribalRequest,
      last_refresh: record.lastRefresh,
      hash: record.hash,
      raw: record,
    },
  };
}

function listLimit(params: SubjectListParams, fallback: number): number {
  const value = params.limit;
  if (value === undefined || !Number.isFinite(value) || value < 1) return fallback;
  return Math.min(Math.trunc(value), fallback);
}

function escapeOData(value: string): string {
  return value.replace(/'/g, "''");
}

function filterClause(config: Config): string | undefined {
  const clauses: string[] = [];
  if (config.state) clauses.push(`state eq '${escapeOData(config.state)}'`);
  if (config.declarationType) clauses.push(`declarationType eq '${escapeOData(config.declarationType)}'`);
  if (config.incidentType) clauses.push(`incidentType eq '${escapeOData(config.incidentType)}'`);
  if (config.fyDeclared !== undefined) clauses.push(`fyDeclared eq ${config.fyDeclared}`);
  if (config.declaredSince) clauses.push(`declarationDate ge '${escapeOData(config.declaredSince)}'`);
  if (config.declaredBefore) clauses.push(`declarationDate lt '${escapeOData(config.declaredBefore)}'`);
  return clauses.length > 0 ? clauses.join(" and ") : undefined;
}

function matchesConfiguredFilters(config: Config, record: DisasterDeclarationRecord): boolean {
  if (!declarationKey(record)) return false;
  if (!config.localQuery) return true;
  const needle = config.localQuery.toLowerCase();
  const haystack = [
    record.femaDeclarationString,
    record.disasterNumber,
    record.state,
    record.declarationType,
    record.incidentType,
    record.declarationTitle,
    record.designatedArea,
    record.declarationRequestNumber,
    record.incidentId,
    record.region,
  ].filter((value): value is string | number => value !== undefined && value !== null).join(" ").toLowerCase();
  return haystack.includes(needle);
}

function matchesFilters(config: Config, record: DisasterDeclarationRecord, params: SubjectListParams): boolean {
  if (!matchesConfiguredFilters(config, record)) return false;
  const subject = subjectFromRecord(record);
  if (params.status && params.status.length > 0 && !params.status.includes(subject.status)) return false;
  if (params.assignee && params.assignee.length > 0 && (!subject.assignee || !params.assignee.includes(subject.assignee))) return false;
  const labels = new Set(subject.labels ?? []);
  if (params.labels_all && !params.labels_all.every((labelName) => labels.has(labelName))) return false;
  if (params.labels_any && params.labels_any.length > 0 && !params.labels_any.some((labelName) => labels.has(labelName))) return false;
  if (params.updated_since && new Date(subject.updated_at) < new Date(params.updated_since)) return false;
  return true;
}

class OpenFemaDisasterDeclarationsClient {
  constructor(private readonly config: Config) {}

  async requestJson(query: Record<string, string | number | undefined>): Promise<DisasterDeclarationRecord[]> {
    const url = new URL(this.config.apiUrl);
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": `${NAME}/${VERSION} (https://github.com/launchapp-dev/${NAME}; mailto:opensource@launchapp.dev)`,
      },
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`OpenFEMA API ${response.status} ${response.statusText}: ${text.slice(0, 500)}`);
    const parsed = JSON.parse(text) as OpenFemaResponse;
    return parsed.DisasterDeclarationsSummaries ?? [];
  }

  async list(): Promise<DisasterDeclarationRecord[]> {
    return this.requestJson({
      "$top": this.config.limit,
      "$orderby": "declarationDate desc",
      "$filter": filterClause(this.config),
    });
  }

  async get(id: string): Promise<DisasterDeclarationRecord> {
    const records = await this.requestJson({ "$top": 1, "$filter": `id eq '${escapeOData(id)}'` });
    const record = records[0];
    if (!record) throw new Error(`OpenFEMA disaster declaration not found: ${id}`);
    return record;
  }
}

function buildBackend(): SubjectBackend {
  let cached: { client: OpenFemaDisasterDeclarationsClient; config: Config } | null = null;
  const runtime = (): { client: OpenFemaDisasterDeclarationsClient; config: Config } => {
    if (!cached) {
      const config = readConfig();
      cached = { client: new OpenFemaDisasterDeclarationsClient(config), config };
    }
    return cached;
  };
  return {
    async list(params) {
      const { client, config } = runtime();
      const records = await client.list();
      return {
        subjects: records
          .filter((record) => matchesFilters(config, record, params))
          .map((record) => subjectFromRecord(record))
          .slice(0, listLimit(params, config.limit)),
        next_cursor: null,
        fetched_at: new Date().toISOString(),
      };
    },
    async get(params) {
      const { client } = runtime();
      return subjectFromRecord(await client.get(parseOpenFemaDeclarationSubjectId(params.id)));
    },
    schema() {
      return {
        kinds: [SUBJECT_KIND],
        status_values: ["ready", "in-progress", "blocked", "done", "cancelled"],
        supports_watch: false,
        supports_create: false,
        supports_pagination: false,
        native_status_values: ["dr", "em", "fm", "unknown"],
        status_dispatch_hints: [
          { native_status: "dr", status: "in-progress" },
          { native_status: "em", status: "in-progress" },
          { native_status: "fm", status: "in-progress" },
        ],
        custom_fields: ["fema_declaration_string", "disaster_number", "state", "declaration_type", "declaration_date", "fy_declared", "incident_type", "declaration_title", "designated_area", "place_code", "incident_id", "region", "ih_program_declared", "ia_program_declared", "pa_program_declared", "hm_program_declared", "incident_begin_date", "incident_end_date", "disaster_closeout_date", "tribal_request", "last_refresh", "hash", "raw"],
      };
    },
    async health() {
      try {
        const { client } = runtime();
        await client.list();
        return { status: "healthy", uptime_ms: null, memory_usage_bytes: null, last_error: null };
      } catch (err) {
        return { status: "unhealthy", uptime_ms: null, memory_usage_bytes: null, last_error: String(err) };
      }
    },
  };
}

export {
  OpenFemaDisasterDeclarationsClient,
  declarationKey,
  descriptionFromRecord,
  filterClause,
  labelsFromRecord,
  listLimit,
  matchesConfiguredFilters,
  matchesFilters,
  nativeStatus,
  openFemaDeclarationSubjectId,
  parseOpenFemaDeclarationSubjectId,
  priorityFromRecord,
  statusFromRecord,
  subjectFromRecord,
  timestampFromOpenFema,
  titleFromRecord,
};

const plugin = definePlugin({
  kind: PluginKind.SubjectBackend,
  name: NAME,
  version: VERSION,
  description: "OpenFEMA disaster declarations subject backend plugin for Animus",
  subject_kinds: [SUBJECT_KIND],
  env_required: [
    { name: "OPENFEMA_DISASTER_DECLARATIONS_API_URL", description: `Optional OpenFEMA API URL. Defaults to ${DEFAULT_API_URL}.`, required: false },
    { name: "OPENFEMA_DISASTER_DECLARATIONS_STATE", description: "Optional state or territory code filter, for example CA.", required: false },
    { name: "OPENFEMA_DISASTER_DECLARATIONS_TYPE", description: "Optional declaration type filter, for example DR, EM, or FM.", required: false },
    { name: "OPENFEMA_DISASTER_DECLARATIONS_INCIDENT_TYPE", description: "Optional incident type filter, for example Flood or Fire.", required: false },
    { name: "OPENFEMA_DISASTER_DECLARATIONS_FY", description: "Optional fiscal year declared filter.", required: false },
    { name: "OPENFEMA_DISASTER_DECLARATIONS_DECLARED_SINCE", description: "Optional declarationDate lower bound used in an OData filter.", required: false },
    { name: "OPENFEMA_DISASTER_DECLARATIONS_DECLARED_BEFORE", description: "Optional declarationDate upper bound used in an OData filter.", required: false },
    { name: "OPENFEMA_DISASTER_DECLARATIONS_LOCAL_QUERY", description: "Optional local text query applied to declaration rows after fetch.", required: false },
    { name: "OPENFEMA_DISASTER_DECLARATIONS_LIMIT", description: "Optional maximum declaration row count from 1 to 100. Defaults to 20.", required: false },
  ],
  impl: buildBackend(),
});

function isDirectRun(): boolean {
  const entry = process.argv[1] ?? "";
  return entry.endsWith("index.cjs") || entry.endsWith("index.js") || entry.endsWith(NAME);
}

if (isDirectRun()) {
  plugin.run().catch((err) => {
    process.stderr.write(`[${NAME}] fatal: ${String(err)}\n`);
    process.exit(1);
  });
}
