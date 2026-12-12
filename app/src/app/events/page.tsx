import Link from "next/link";
import { getDb } from "@/db/client";
import { listEvents } from "@/data/repo";
import { coverage } from "@/domain/schedule";
import { formatDay } from "@/domain/dates";
import { createEvent } from "../actions";
import { Flash, type SearchParams } from "../flash";

export const dynamic = "force-dynamic";

const today = () => new Date().toISOString().slice(0, 10);

export default async function EventsPage({ searchParams }: { searchParams: SearchParams }) {
  const flash = await searchParams;
  const events = listEvents(getDb(), today());
  return (
    <>
      <h1>Cultos e eventos</h1>
      <Flash {...flash} />
      <form action={createEvent} className="row">
        <input name="title" placeholder="Culto de domingo" aria-label="Título" required />
        <input name="date" type="date" aria-label="Data" required />
        <input name="time" type="time" aria-label="Horário" defaultValue="19:00" required />
        <button>Criar evento</button>
      </form>
      {events.length === 0 ? (
        <p className="muted">Nenhum evento a partir de hoje.</p>
      ) : (
        <table>
          <thead>
            <tr><th>Data</th><th>Horário</th><th>Evento</th><th>Escala</th></tr>
          </thead>
          <tbody>
            {events.map((e) => (
              <tr key={e.id}>
                <td>{formatDay(e.date)}</td>
                <td>{e.time}</td>
                <td><Link href={`/events/${e.id}`}>{e.title}</Link></td>
                <td>
                  <span className={`badge ${coverage(e.filled, e.needed)}`}>
                    {e.filled}/{e.needed}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
