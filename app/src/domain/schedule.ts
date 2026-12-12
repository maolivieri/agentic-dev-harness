/**
 * Scheduling rules — pure functions, no database. Everything the UI shows as
 * an error or a warning about an assignment is decided here.
 */

export type IssueCode = "not-qualified" | "duplicate" | "other-role" | "unavailable";

export interface Issue {
  /** `error` blocks the assignment; `warning` lets a leader decide. */
  level: "error" | "warning";
  code: IssueCode;
}

export interface VolunteerFacts {
  id: number;
  name: string;
  roleIds: number[];
  /** Days (YYYY-MM-DD) the volunteer said they cannot serve. */
  unavailableDates: string[];
}

export interface AssignmentFacts {
  volunteerId: number;
  roleId: number;
}

export interface AssignmentCheck {
  eventDate: string;
  roleId: number;
  volunteer: VolunteerFacts;
  /** Assignments already made for this event. */
  eventAssignments: AssignmentFacts[];
}

export function checkAssignment({ eventDate, roleId, volunteer, eventAssignments }: AssignmentCheck): Issue[] {
  const issues: Issue[] = [];
  if (!volunteer.roleIds.includes(roleId)) issues.push({ level: "error", code: "not-qualified" });
  const mine = eventAssignments.filter((a) => a.volunteerId === volunteer.id);
  if (mine.some((a) => a.roleId === roleId)) issues.push({ level: "error", code: "duplicate" });
  // Small teams often need one person in two roles (sings and plays) — allowed,
  // but the leader should see it.
  else if (mine.length > 0) issues.push({ level: "warning", code: "other-role" });
  if (volunteer.unavailableDates.includes(eventDate)) issues.push({ level: "warning", code: "unavailable" });
  return issues;
}

export const hasError = (issues: Issue[]) => issues.some((i) => i.level === "error");

export interface Candidate {
  volunteer: VolunteerFacts;
  issues: Issue[];
  /** Assignments the volunteer already has in the event's month. */
  monthLoad: number;
}

/**
 * Volunteers who can take a role at an event, best first: no warnings before
 * warnings, then whoever served least this month (spreads the load), then by
 * name. Volunteers with a blocking error are left out.
 */
export function rankCandidates(
  check: Omit<AssignmentCheck, "volunteer">,
  volunteers: VolunteerFacts[],
  monthLoad: Map<number, number>,
): Candidate[] {
  return volunteers
    .map((volunteer) => ({
      volunteer,
      issues: checkAssignment({ ...check, volunteer }),
      monthLoad: monthLoad.get(volunteer.id) ?? 0,
    }))
    .filter((c) => !hasError(c.issues))
    .sort(
      (a, b) =>
        a.issues.length - b.issues.length ||
        a.monthLoad - b.monthLoad ||
        a.volunteer.name.localeCompare(b.volunteer.name, "pt-BR"),
    );
}

/** How full a role is at an event. */
export function coverage(assigned: number, needed: number): "empty" | "partial" | "full" {
  if (assigned === 0) return "empty";
  return assigned >= needed ? "full" : "partial";
}

export const ISSUE_LABEL: Record<IssueCode, string> = {
  "not-qualified": "não exerce esta função",
  duplicate: "já está nesta função",
  "other-role": "já escalado em outra função",
  unavailable: "indisponível nesta data",
};
