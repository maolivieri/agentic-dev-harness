import { getDb } from "@/db/client";
import { listMinistries } from "@/data/repo";
import { createMinistry, createRole } from "../actions";
import { Flash, type SearchParams } from "../flash";

export const dynamic = "force-dynamic";

export default async function MinistriesPage({ searchParams }: { searchParams: SearchParams }) {
  const flash = await searchParams;
  const ministries = listMinistries(getDb());
  return (
    <>
      <h1>Ministérios</h1>
      <Flash {...flash} />
      <form action={createMinistry} className="row">
        <input name="name" placeholder="Louvor" aria-label="Nome do ministério" required />
        <button>Criar ministério</button>
      </form>
      {ministries.map((m) => (
        <section key={m.id} className="card" aria-label={m.name}>
          <h2>{m.name}</h2>
          <ul>
            {m.roles.map((r) => (
              <li key={r.id}>
                {r.name} <span className="muted">· {r.needed} por evento</span>
              </li>
            ))}
          </ul>
          <form action={createRole} className="row">
            <input type="hidden" name="ministryId" value={m.id} />
            <input name="name" placeholder="Função (ex.: Vocal)" aria-label={`Nova função em ${m.name}`} required />
            <input name="needed" type="number" min={1} max={20} defaultValue={1} aria-label="Pessoas por evento" />
            <button>Adicionar função</button>
          </form>
        </section>
      ))}
    </>
  );
}
