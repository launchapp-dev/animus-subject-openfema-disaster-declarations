import { describe, expect, it } from "vitest";
import {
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
} from "./index";

const config = {
  apiUrl: "https://www.fema.gov/api/open/v2/DisasterDeclarationsSummaries",
  limit: 20,
};

const record = {
  femaDeclarationString: "EM-3646-CA",
  disasterNumber: 3646,
  state: "CA",
  declarationType: "EM",
  declarationDate: "2026-05-25T00:00:00.000Z",
  fyDeclared: 2026,
  incidentType: "Chemical",
  declarationTitle: "CHEMICAL RELEASE",
  paProgramDeclared: true,
  incidentBeginDate: "2026-05-21T00:00:00.000Z",
  incidentEndDate: null,
  designatedArea: "Orange (County)",
  placeCode: "99059",
  incidentId: "2026052301",
  region: 9,
  lastRefresh: "2026-05-25T17:01:20.115Z",
  id: "18b3da97-0da2-4aac-b1b0-d94279e1c111",
};

describe("OpenFEMA disaster declaration helpers", () => {
  it("builds ids and parses ids", () => {
    expect(declarationKey(record)).toBe("18b3da97-0da2-4aac-b1b0-d94279e1c111");
    expect(openFemaDeclarationSubjectId(record)).toBe("openfema.disaster_declaration:18b3da97-0da2-4aac-b1b0-d94279e1c111");
    expect(parseOpenFemaDeclarationSubjectId("openfema.disaster_declaration:18b3da97-0da2-4aac-b1b0-d94279e1c111")).toBe("18b3da97-0da2-4aac-b1b0-d94279e1c111");
  });

  it("maps records to subjects", () => {
    const subject = subjectFromRecord(record, "2026-05-30T00:00:00.000Z");
    expect(subject.kind).toBe("openfema.disaster_declaration");
    expect(subject.title).toContain("CHEMICAL RELEASE");
    expect(subject.status).toBe("in-progress");
    expect(subject.native_status).toBe("em");
    expect(subject.priority).toBe(1);
    expect(subject.custom?.disaster_number).toBe(3646);
  });

  it("formats dates, text, status, and priority", () => {
    expect(timestampFromOpenFema("2026-05-25T00:00:00.000Z")).toBe("2026-05-25T00:00:00.000Z");
    expect(nativeStatus(record)).toBe("em");
    expect(statusFromRecord({ ...record, incidentEndDate: "2026-05-26T00:00:00.000Z" })).toBe("ready");
    expect(statusFromRecord({ ...record, disasterCloseoutDate: "2026-06-01T00:00:00.000Z" })).toBe("done");
    expect(priorityFromRecord({ ...record, disasterCloseoutDate: "2026-06-01T00:00:00.000Z" })).toBe(4);
    expect(titleFromRecord(record)).toContain("EM-3646-CA");
    expect(descriptionFromRecord(record)).toContain("Programs: PA");
  });

  it("labels and filters records", () => {
    expect(labelsFromRecord(record)).toContain("state:ca");
    expect(matchesConfiguredFilters({ ...config, localQuery: "orange" }, record)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, localQuery: "hurricane" }, record)).toBe(false);
    expect(matchesFilters(config, record, { labels_all: ["openfema", "program:pa"] })).toBe(true);
    expect(matchesFilters(config, record, { status: ["done"] })).toBe(false);
    expect(listLimit({ limit: 2 }, 20)).toBe(2);
    expect(listLimit({ limit: 500 }, 20)).toBe(20);
  });

  it("builds OData filters", () => {
    expect(filterClause({ ...config, state: "CA", declarationType: "EM", fyDeclared: 2026 })).toBe("state eq 'CA' and declarationType eq 'EM' and fyDeclared eq 2026");
    expect(filterClause(config)).toBeUndefined();
  });
});
