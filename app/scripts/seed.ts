/**
 * Fill a database with FICTITIOUS data for demos and screenshots.
 * Never load real people here: names and contacts of volunteers are personal
 * data. Usage: DATABASE_PATH=data/demo.db npm run db:seed -w app
 */
import { createDb } from "../src/db/client";
import * as repo from "../src/data/repo";

const file = process.env.DATABASE_PATH ?? "data/demo.db";
const db = createDb(file);
if (repo.listMinistries(db).length > 0) {
  console.log(`${file} already has data — nothing done.`);
  process.exit(0);
}

const worship = repo.createMinistry(db, "Louvor");
const vocal = repo.createRole(db, worship.id, "Vocal", 2).id;
const guitar = repo.createRole(db, worship.id, "Violão").id;
const keys = repo.createRole(db, worship.id, "Teclado").id;
const drums = repo.createRole(db, worship.id, "Bateria").id;
const media = repo.createMinistry(db, "Mídia");
const sound = repo.createRole(db, media.id, "Mesa de som").id;
const slides = repo.createRole(db, media.id, "Projeção").id;

const people: [string, number[]][] = [
  ["Alice Teste", [vocal]],
  ["Bruno Exemplo", [guitar, vocal]],
  ["Carla Demo", [keys]],
  ["Diego Ficção", [drums]],
  ["Elisa Modelo", [vocal, slides]],
  ["Fábio Amostra", [sound]],
  ["Gabi Fictícia", [sound, slides]],
];
const ids = people.map(([name, roleIds]) => repo.createVolunteer(db, { name, roleIds }).id);

const sundays = ["2027-01-03", "2027-01-10", "2027-01-17", "2027-01-24", "2027-01-31"];
const events = sundays.map((date) => repo.createEvent(db, { title: "Culto de domingo", date, time: "19:00" }).id);
repo.addUnavailability(db, ids[0], "2027-01-10", "viagem");
repo.assign(db, { eventId: events[0], roleId: vocal, volunteerId: ids[0] });
repo.assign(db, { eventId: events[0], roleId: guitar, volunteerId: ids[1] });
repo.assign(db, { eventId: events[0], roleId: sound, volunteerId: ids[5] });

console.log(`Seeded ${file}: 2 ministries, ${people.length} volunteers, ${events.length} events.`);
