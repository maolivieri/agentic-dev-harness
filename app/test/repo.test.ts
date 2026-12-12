import { beforeEach, describe, expect, it } from "vitest";
import { createDb, type Db } from "@/db/client";
import * as repo from "@/data/repo";

let db: Db;
let vocal: number;
let guitar: number;
let ana: number;
let bia: number;
let sunday: number;

beforeEach(() => {
  db = createDb(":memory:");
  const worship = repo.createMinistry(db, "Louvor");
  vocal = repo.createRole(db, worship.id, "Vocal", 2).id;
  guitar = repo.createRole(db, worship.id, "Violão").id;
  ana = repo.createVolunteer(db, { name: "Ana", roleIds: [vocal, guitar] }).id;
  bia = repo.createVolunteer(db, { name: "Bia", roleIds: [vocal] }).id;
  sunday = repo.createEvent(db, { title: "Culto", date: "2026-12-20", time: "19:00" }).id;
});

describe("repo", () => {
  it("assigns and shows the schedule per ministry and role", () => {
    expect(repo.assign(db, { eventId: sunday, roleId: vocal, volunteerId: ana })).toEqual([]);
    const schedule = repo.eventSchedule(db, sunday)!;
    const [worship] = schedule.ministries;
    const vocalSlot = worship.slots.find((s) => s.role.name === "Vocal")!;
    expect(vocalSlot.assigned.map((a) => a.name)).toEqual(["Ana"]);
    expect(vocalSlot.candidates.map((c) => c.volunteer.name)).toEqual(["Bia"]);
    // Ana can still play guitar, with a warning, after anyone without one.
    const guitarSlot = worship.slots.find((s) => s.role.name === "Violão")!;
    expect(guitarSlot.candidates[0].issues).toEqual([{ level: "warning", code: "other-role" }]);
  });

  it("refuses a blocked assignment and stores nothing", () => {
    expect(() => repo.assign(db, { eventId: sunday, roleId: guitar, volunteerId: bia })).toThrow(repo.AssignmentError);
    expect(repo.eventSchedule(db, sunday)!.ministries[0].slots.every((s) => s.assigned.length === 0)).toBe(true);
  });

  it("returns warnings for an unavailable volunteer but still assigns", () => {
    repo.addUnavailability(db, bia, "2026-12-20", "viagem");
    expect(repo.assign(db, { eventId: sunday, roleId: vocal, volunteerId: bia })).toEqual([
      { level: "warning", code: "unavailable" },
    ]);
  });

  it("counts filled slots against what the roles need", () => {
    repo.assign(db, { eventId: sunday, roleId: vocal, volunteerId: ana });
    const [event] = repo.listEvents(db, "2026-12-01");
    expect(event).toMatchObject({ filled: 1, needed: 3 });
    expect(repo.listEvents(db, "2026-12-21")).toEqual([]);
  });

  it("counts the month's load per volunteer", () => {
    const later = repo.createEvent(db, { title: "Culto", date: "2026-12-27", time: "19:00" }).id;
    const nextMonth = repo.createEvent(db, { title: "Culto", date: "2027-01-03", time: "19:00" }).id;
    repo.assign(db, { eventId: sunday, roleId: vocal, volunteerId: ana });
    repo.assign(db, { eventId: later, roleId: vocal, volunteerId: ana });
    repo.assign(db, { eventId: nextMonth, roleId: vocal, volunteerId: ana });
    expect(repo.monthLoad(db, "2026-12").get(ana)).toBe(2);
  });

  it("removes assignments with their event", () => {
    repo.assign(db, { eventId: sunday, roleId: vocal, volunteerId: ana });
    repo.deleteEvent(db, sunday);
    expect(repo.monthLoad(db, "2026-12").size).toBe(0);
  });

  it("ignores a repeated unavailable day", () => {
    repo.addUnavailability(db, ana, "2026-12-20");
    repo.addUnavailability(db, ana, "2026-12-20");
    expect(repo.volunteerFacts(db).find((v) => v.id === ana)!.unavailableDates).toEqual(["2026-12-20"]);
  });
});
