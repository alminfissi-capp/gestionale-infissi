import { notFound } from 'next/navigation'
import { requireAccesso } from '@/lib/permessi'
import { getProgettoInox } from '@/actions/inox'
import { InoxEngine as E } from '@/lib/inox/motore'
import { progettoPerDocumenti } from '@/lib/inox/documenti'
import { nomeCliente } from '@/lib/inox/cliente'
import StampaOfficina from '@/components/inox/StampaOfficina'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Scheda officina inox' }

// Stili della scheda officina del programma originale (wrap() del motore), limitati al foglio.
const STILE = `.officina{font:14px/1.45 Arial,sans-serif;color:#111;margin:24px auto;max-width:1000px;padding:0 12px}
.officina table{border-collapse:collapse;width:100%;margin:6px 0}.officina th,.officina td{border:1px solid #bbb;padding:4px 6px;text-align:left}
.officina th{background:#eee}.officina h2{margin:22px 0 6px;font-size:18px}.officina h3{font-size:14px;margin:12px 0 4px}
.officina svg{width:100%;height:auto}.officina h2,.officina svg,.officina table{break-inside:avoid}
.officina .vetrina+.vetrina{break-before:page}@page{size:A4;margin:12mm}`

export default async function SchedaOfficinaInoxPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAccesso('rilievo')
  const { id } = await params
  const dati = await getProgettoInox(id)
  if ('errore' in dati) notFound()
  const cliente = nomeCliente(dati.progetto.cliente_snapshot)
  return (
    <>
      <style>{STILE}</style>
      <StampaOfficina progettoId={id} />
      <div className="officina">
        {dati.vetrine.length === 0 && <p>Nessuna vetrina nel progetto.</p>}
        {dati.vetrine.map((v, i) => {
          const p = progettoPerDocumenti(v.progetto, { nome: dati.progetto.nome, posizione: v.posizione, cliente })
          return (
            <section key={v.id} className="vetrina">
              <p style={{ margin: '0 0 4px', color: '#555' }}>Vetrina {i + 1} di {dati.vetrine.length} · quantità {v.quantita}</p>
              {/* HTML del motore: ogni testo passa da esc() */}
              <div dangerouslySetInnerHTML={{ __html: E.html.sheetBody(p) }} />
            </section>
          )
        })}
      </div>
    </>
  )
}
