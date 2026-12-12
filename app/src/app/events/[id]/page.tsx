import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { eventSchedule } from "@/data/repo";
import { coverage, ISSUE_LABEL } from "@/domain/schedule";
import { formatDay } from "@/domain/dates";
import { assign, deleteEvent, unassign } from "../../actions";
import { Flash, type SearchParams } from "../../flash";

export const dynamic = "force-dynamic";

export default async function EventPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: SearchParams;
}) {
  const [{ id }, flash] = await Promise.all([params, searchParams]);
  const schedule = eventSchedule(getDb(), Number(id));
  if (!schedule) notFound();
  const { event, ministries } = schedule;

  return (
    <>
      <p><Link href="/events">← Eventos</Link></p>
      <h1>{event.title}</h1>
      <p className="muted">{formatDay(event.date)} · {event.time}</p>
      <Flash {...flash} />
      {ministries.length === 0 && (
        <p>Cadastre um ministério e suas funções em <Link href="/ministries">Ministérios</Link>.</p>
      )}
      {ministries.map((m) => (
        <section key={m.id} aria-label={m.name}>
          <h2>{m.name}</h2>
          {m.slots.map(({ role, assigned, candidates }) => (
            <div key={role.id} className="slot" data-testid={`slot-${role.name}`}>
              <h3>
                {role.name}{" "}
                <span className={`badge ${coverage(assigned.length, role.needed)}`}>
                  {assigned.length}/{role.needed}
                </span>
              </h3>
              <ul>
                {assigned.map((a) => (
                  <li key={a.assignmentId}>
                    {a.name}
                    {a.issues.map((i) => (
                      <span key={i.code} className="tag warning">{ISSUE_LABEL[i.code]}</span>
                    ))}
                    <form action={unassign} className="inline">
                      <input type="hidden" name="eventId" value={event.id} />
                      <input type="hidden" name="assignmentId" value={a.assignmentId} />
                      <button className="link" aria-label={`Remover ${a.name}`}>remover</button>
                    </form>
                  </li>
                ))}
              </ul>
              {candidates.length > 0 ? (
                <form action={assign} className="row">
                  <input type="hidden" name="eventId" value={event.id} />
                  <input type="hidden" name="roleId" value={role.id} />
                  <select name="volunteerId" aria-label={`Voluntário para ${role.name}`} required>
                    {candidates.map((c) => (
                      <option key={c.volunteer.id} value={c.volunteer.id}>
                        {c.volunteer.name} · {c.monthLoad}× no mês
                        {c.issues.map((i) => ` · ${ISSUE_LABEL[i.code]}`).join("")}
                      </option>
                    ))}
                  </select>
                  <button>Escalar</button>
                </form>
              ) : (
                <p className="muted">Ninguém disponível para esta função.</p>
              )}
            </div>
          ))}
        </section>
      ))}
      <form action={deleteEvent} className="danger-zone">
        <input type="hidden" name="eventId" value={event.id} />
        <button className="danger">Excluir evento</button>
      </form>
    </>
  );
}
