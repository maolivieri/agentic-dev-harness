"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db/client";
import * as repo from "@/data/repo";
import { isDay } from "@/domain/dates";
import { ISSUE_LABEL } from "@/domain/schedule";

const id = z.coerce.number().int().positive();
const name = z.string().trim().min(1).max(100);
const day = z.string().refine(isDay, "data inválida");
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "horário inválido");

/** Redirect back with a message in the query string — forms work without JS. */
function back(path: string, params: Record<string, string>): never {
  redirect(`${path}?${new URLSearchParams(params)}`);
}

function parse<T>(schema: z.ZodType<T>, data: unknown, path: string): T {
  const r = schema.safeParse(data);
  if (!r.success) back(path, { error: r.error.issues.map((i) => i.message).join("; ") });
  return r.data;
}

const isUniqueViolation = (err: unknown) => String((err as Error)?.message).includes("UNIQUE");

export async function createMinistry(form: FormData) {
  const input = parse(z.object({ name }), { name: form.get("name") }, "/ministries");
  try {
    repo.createMinistry(getDb(), input.name);
  } catch (err) {
    if (isUniqueViolation(err)) back("/ministries", { error: "Já existe um ministério com esse nome." });
    throw err;
  }
  revalidatePath("/ministries");
}

export async function createRole(form: FormData) {
  const input = parse(
    z.object({ ministryId: id, name, needed: z.coerce.number().int().min(1).max(20) }),
    { ministryId: form.get("ministryId"), name: form.get("name"), needed: form.get("needed") || 1 },
    "/ministries",
  );
  try {
    repo.createRole(getDb(), input.ministryId, input.name, input.needed);
  } catch (err) {
    if (isUniqueViolation(err)) back("/ministries", { error: "Essa função já existe neste ministério." });
    throw err;
  }
  revalidatePath("/ministries");
}

export async function createVolunteer(form: FormData) {
  const input = parse(
    z.object({ name, email: z.email().nullable(), roleIds: z.array(id) }),
    { name: form.get("name"), email: form.get("email") || null, roleIds: form.getAll("roleIds") },
    "/volunteers",
  );
  repo.createVolunteer(getDb(), input);
  revalidatePath("/volunteers");
}

export async function addUnavailability(form: FormData) {
  const input = parse(
    z.object({ volunteerId: id, date: day, note: z.string().trim().max(200).nullable() }),
    { volunteerId: form.get("volunteerId"), date: form.get("date"), note: form.get("note") || null },
    "/volunteers",
  );
  repo.addUnavailability(getDb(), input.volunteerId, input.date, input.note);
  revalidatePath("/volunteers");
}

export async function removeUnavailability(form: FormData) {
  repo.removeUnavailability(getDb(), parse(id, form.get("id"), "/volunteers"));
  revalidatePath("/volunteers");
}

export async function createEvent(form: FormData) {
  const input = parse(
    z.object({ title: name, date: day, time }),
    { title: form.get("title"), date: form.get("date"), time: form.get("time") },
    "/events",
  );
  const event = repo.createEvent(getDb(), input);
  redirect(`/events/${event.id}`);
}

export async function deleteEvent(form: FormData) {
  repo.deleteEvent(getDb(), parse(id, form.get("eventId"), "/events"));
  revalidatePath("/events");
  redirect("/events");
}

export async function assign(form: FormData) {
  const eventId = parse(id, form.get("eventId"), "/events");
  const path = `/events/${eventId}`;
  const input = parse(
    z.object({ roleId: id, volunteerId: id }),
    { roleId: form.get("roleId"), volunteerId: form.get("volunteerId") },
    path,
  );
  let warnings: string[];
  try {
    warnings = repo.assign(getDb(), { eventId, ...input }).map((i) => ISSUE_LABEL[i.code]);
  } catch (err) {
    if (err instanceof repo.AssignmentError) {
      back(path, { error: err.issues.map((i) => ISSUE_LABEL[i.code]).join("; ") });
    }
    throw err;
  }
  revalidatePath(path);
  if (warnings.length) back(path, { warning: `Escalado com aviso: ${warnings.join("; ")}.` });
}

export async function unassign(form: FormData) {
  const eventId = parse(id, form.get("eventId"), "/events");
  repo.unassign(getDb(), parse(id, form.get("assignmentId"), `/events/${eventId}`));
  revalidatePath(`/events/${eventId}`);
}
