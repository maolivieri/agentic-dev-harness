import { sqliteTable, integer, text, primaryKey, uniqueIndex } from "drizzle-orm/sqlite-core";

/** A ministry: worship, media, welcome team, kids… */
export const ministries = sqliteTable("ministries", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull().unique(),
});

/** A role inside a ministry (vocals, guitar, sound desk) and how many people
 *  each event needs in it. */
export const roles = sqliteTable(
  "roles",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    ministryId: integer("ministry_id")
      .notNull()
      .references(() => ministries.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    needed: integer("needed").notNull().default(1),
  },
  (t) => [uniqueIndex("roles_ministry_name").on(t.ministryId, t.name)],
);

export const volunteers = sqliteTable("volunteers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  email: text("email"),
});

/** Which roles a volunteer can serve in. */
export const volunteerRoles = sqliteTable(
  "volunteer_roles",
  {
    volunteerId: integer("volunteer_id")
      .notNull()
      .references(() => volunteers.id, { onDelete: "cascade" }),
    roleId: integer("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.volunteerId, t.roleId] })],
);

/** Days a volunteer cannot serve. `date` is a local calendar day, YYYY-MM-DD. */
export const unavailability = sqliteTable(
  "unavailability",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    volunteerId: integer("volunteer_id")
      .notNull()
      .references(() => volunteers.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    note: text("note"),
  },
  (t) => [uniqueIndex("unavailability_volunteer_date").on(t.volunteerId, t.date)],
);

/** A service or event. Date and time are stored as local wall-clock strings
 *  (YYYY-MM-DD, HH:MM): a 10:00 service is at 10:00 wherever the server runs. */
export const events = sqliteTable("events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  date: text("date").notNull(),
  time: text("time").notNull(),
});

/** Who serves in which role at which event. */
export const assignments = sqliteTable(
  "assignments",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    eventId: integer("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    roleId: integer("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
    volunteerId: integer("volunteer_id")
      .notNull()
      .references(() => volunteers.id, { onDelete: "cascade" }),
  },
  (t) => [uniqueIndex("assignments_event_role_volunteer").on(t.eventId, t.roleId, t.volunteerId)],
);
