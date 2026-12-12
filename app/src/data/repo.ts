/**
 * Data access. Every function takes the database as its first argument so
 * tests run against an in-memory database.
 */
import { asc, eq, gte, like } from "drizzle-orm";
import type { Db } from "../db/client";
import { assignments, events, ministries, roles, unavailability, volunteerRoles, volunteers } from "../db/schema";
import { checkAssignment, hasError, rankCandidates, type Candidate, type Issue, type VolunteerFacts } from "../domain/schedule";
import { monthOf } from "../domain/dates";

// ── Ministries and roles ────────────────────────────────────────────────────

export function createMinistry(db: Db, name: string) {
  return db.insert(ministries).values({ name }).returning().get();
}

export function createRole(db: Db, ministryId: number, name: string, needed = 1) {
  return db.insert(roles).values({ ministryId, name, needed }).returning().get();
}

export function listMinistries(db: Db) {
  const all = db.select().from(ministries).orderBy(asc(ministries.name)).all();
  const allRoles = db.select().from(roles).orderBy(asc(roles.name)).all();
  return all.map((m) => ({ ...m, roles: allRoles.filter((r) => r.ministryId === m.id) }));
}

// ── Volunteers ──────────────────────────────────────────────────────────────

export function createVolunteer(db: Db, input: { name: string; email?: string | null; roleIds: number[] }) {
  return db.transaction((tx) => {
    const v = tx.insert(volunteers).values({ name: input.name, email: input.email ?? null }).returning().get();
    for (const roleId of input.roleIds) tx.insert(volunteerRoles).values({ volunteerId: v.id, roleId }).run();
    return v;
  });
}

export function addUnavailability(db: Db, volunteerId: number, date: string, note?: string | null) {
  db.insert(unavailability).values({ volunteerId, date, note: note ?? null }).onConflictDoNothing().run();
}

export function removeUnavailability(db: Db, id: number) {
  db.delete(unavailability).where(eq(unavailability.id, id)).run();
}

/** Volunteers with their roles and unavailable days — the facts the rules need. */
export function volunteerFacts(db: Db): (VolunteerFacts & { email: string | null; unavailability: { id: number; date: string; note: string | null }[] })[] {
  const vs = db.select().from(volunteers).orderBy(asc(volunteers.name)).all();
  const vr = db.select().from(volunteerRoles).all();
  const un = db.select().from(unavailability).orderBy(asc(unavailability.date)).all();
  return vs.map((v) => {
    const mine = un.filter((u) => u.volunteerId === v.id);
    return {
      id: v.id,
      name: v.name,
      email: v.email,
      roleIds: vr.filter((r) => r.volunteerId === v.id).map((r) => r.roleId),
      unavailableDates: mine.map((u) => u.date),
      unavailability: mine.map(({ id, date, note }) => ({ id, date, note })),
    };
  });
}

// ── Events and assignments ──────────────────────────────────────────────────

export function createEvent(db: Db, input: { title: string; date: string; time: string }) {
  return db.insert(events).values(input).returning().get();
}

export function deleteEvent(db: Db, id: number) {
  db.delete(events).where(eq(events.id, id)).run();
}

/** Events from `fromDay` on, with how many of the needed slots are filled. */
export function listEvents(db: Db, fromDay: string) {
  const evs = db.select().from(events).where(gte(events.date, fromDay)).orderBy(asc(events.date), asc(events.time)).all();
  const needed = db.select().from(roles).all().reduce((sum, r) => sum + r.needed, 0);
  const all = db.select().from(assignments).all();
  return evs.map((e) => ({ ...e, filled: all.filter((a) => a.eventId === e.id).length, needed }));
}

/** Assignments per volunteer in a month (YYYY-MM). */
export function monthLoad(db: Db, month: string): Map<number, number> {
  const rows = db
    .select({ volunteerId: assignments.volunteerId })
    .from(assignments)
    .innerJoin(events, eq(events.id, assignments.eventId))
    .where(like(events.date, `${month}-%`))
    .all();
  const load = new Map<number, number>();
  for (const r of rows) load.set(r.volunteerId, (load.get(r.volunteerId) ?? 0) + 1);
  return load;
}

export interface RoleSlot {
  role: { id: number; name: string; needed: number };
  assigned: { assignmentId: number; volunteerId: number; name: string; issues: Issue[] }[];
  candidates: Candidate[];
}

/** Everything the event page shows: per ministry, per role, who is assigned
 *  (with any warnings) and who could be added, ranked. */
export function eventSchedule(db: Db, eventId: number) {
  const event = db.select().from(events).where(eq(events.id, eventId)).get();
  if (!event) return null;
  const facts = volunteerFacts(db);
  const byId = new Map(facts.map((v) => [v.id, v]));
  const current = db.select().from(assignments).where(eq(assignments.eventId, eventId)).all();
  const load = monthLoad(db, monthOf(event.date));

  const ministriesWithSlots = listMinistries(db).map((m) => ({
    id: m.id,
    name: m.name,
    slots: m.roles.map((role): RoleSlot => {
      const here = current.filter((a) => a.roleId === role.id);
      return {
        role: { id: role.id, name: role.name, needed: role.needed },
        assigned: here.map((a) => {
          const v = byId.get(a.volunteerId)!;
          const others = current.filter((o) => o.id !== a.id);
          return {
            assignmentId: a.id,
            volunteerId: v.id,
            name: v.name,
            issues: checkAssignment({ eventDate: event.date, roleId: role.id, volunteer: v, eventAssignments: others }),
          };
        }),
        candidates: rankCandidates({ eventDate: event.date, roleId: role.id, eventAssignments: current }, facts, load),
      };
    }),
  }));
  return { event, ministries: ministriesWithSlots };
}

export class AssignmentError extends Error {
  constructor(public issues: Issue[]) {
    super(`assignment blocked: ${issues.map((i) => i.code).join(", ")}`);
  }
}

/** Assign a volunteer to a role at an event. Blocking rules throw
 *  AssignmentError; warnings are returned for the caller to show. */
export function assign(db: Db, input: { eventId: number; roleId: number; volunteerId: number }): Issue[] {
  // better-sqlite3 is synchronous: nothing else runs between the check and the
  // insert, so no transaction is needed for them to agree.
  const event = getEvent(db, input.eventId);
  if (!event) throw new Error(`event ${input.eventId} not found`);
  const volunteer = volunteerFacts(db).find((v) => v.id === input.volunteerId);
  if (!volunteer) throw new Error(`volunteer ${input.volunteerId} not found`);
  const current = db.select().from(assignments).where(eq(assignments.eventId, input.eventId)).all();
  const issues = checkAssignment({ eventDate: event.date, roleId: input.roleId, volunteer, eventAssignments: current });
  if (hasError(issues)) throw new AssignmentError(issues);
  db.insert(assignments).values(input).run();
  return issues;
}

export function unassign(db: Db, assignmentId: number) {
  db.delete(assignments).where(eq(assignments.id, assignmentId)).run();
}

export function getEvent(db: Db, id: number) {
  return db.select().from(events).where(eq(events.id, id)).get();
}
