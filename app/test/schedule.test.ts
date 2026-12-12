import { describe, expect, it } from "vitest";
import { checkAssignment, coverage, rankCandidates, type VolunteerFacts } from "@/domain/schedule";
import { formatDay, isDay } from "@/domain/dates";

const VOCAL = 1;
const GUITAR = 2;
const SUNDAY = "2026-12-20";
const ana: VolunteerFacts = { id: 1, name: "Ana", roleIds: [VOCAL, GUITAR], unavailableDates: [] };

describe("checkAssignment", () => {
  it("accepts a qualified, free volunteer", () => {
    expect(checkAssignment({ eventDate: SUNDAY, roleId: VOCAL, volunteer: ana, eventAssignments: [] })).toEqual([]);
  });

  it("blocks a volunteer who does not serve in the role", () => {
    const issues = checkAssignment({ eventDate: SUNDAY, roleId: 99, volunteer: ana, eventAssignments: [] });
    expect(issues).toEqual([{ level: "error", code: "not-qualified" }]);
  });

  it("blocks the same volunteer twice in the same role", () => {
    const issues = checkAssignment({
      eventDate: SUNDAY, roleId: VOCAL, volunteer: ana,
      eventAssignments: [{ volunteerId: 1, roleId: VOCAL }],
    });
    expect(issues).toContainEqual({ level: "error", code: "duplicate" });
  });

  it("warns, without blocking, when the volunteer already serves in another role", () => {
    const issues = checkAssignment({
      eventDate: SUNDAY, roleId: GUITAR, volunteer: ana,
      eventAssignments: [{ volunteerId: 1, roleId: VOCAL }],
    });
    expect(issues).toEqual([{ level: "warning", code: "other-role" }]);
  });

  it("warns when the volunteer is unavailable that day", () => {
    const issues = checkAssignment({
      eventDate: SUNDAY, roleId: VOCAL, volunteer: { ...ana, unavailableDates: [SUNDAY] }, eventAssignments: [],
    });
    expect(issues).toEqual([{ level: "warning", code: "unavailable" }]);
  });
});

describe("rankCandidates", () => {
  const bia: VolunteerFacts = { id: 2, name: "Bia", roleIds: [VOCAL], unavailableDates: [] };
  const caio: VolunteerFacts = { id: 3, name: "Caio", roleIds: [VOCAL], unavailableDates: [SUNDAY] };
  const davi: VolunteerFacts = { id: 4, name: "Davi", roleIds: [GUITAR], unavailableDates: [] };

  it("drops blocked volunteers, puts warnings last and spreads the month's load", () => {
    const ranked = rankCandidates(
      { eventDate: SUNDAY, roleId: VOCAL, eventAssignments: [] },
      [ana, bia, caio, davi],
      new Map([[1, 3], [2, 1]]),
    );
    expect(ranked.map((c) => c.volunteer.name)).toEqual(["Bia", "Ana", "Caio"]);
    expect(ranked.at(-1)?.issues).toEqual([{ level: "warning", code: "unavailable" }]);
  });

  it("breaks ties by name", () => {
    const ranked = rankCandidates(
      { eventDate: SUNDAY, roleId: VOCAL, eventAssignments: [] },
      [bia, ana],
      new Map(),
    );
    expect(ranked.map((c) => c.volunteer.name)).toEqual(["Ana", "Bia"]);
  });
});

describe("coverage", () => {
  it.each([
    [0, 2, "empty"],
    [1, 2, "partial"],
    [2, 2, "full"],
    [3, 2, "full"],
  ] as const)("%i of %i is %s", (assigned, needed, expected) => {
    expect(coverage(assigned, needed)).toBe(expected);
  });
});

describe("dates", () => {
  it("accepts real calendar days only", () => {
    expect(isDay("2026-12-20")).toBe(true);
    expect(isDay("2026-02-30")).toBe(false);
    expect(isDay("20/12/2026")).toBe(false);
  });

  it("formats the day without shifting it, whatever the server timezone", () => {
    expect(formatDay("2026-12-20")).toMatch(/20/);
    expect(formatDay("2026-12-20")).toMatch(/dom/);
  });
});
