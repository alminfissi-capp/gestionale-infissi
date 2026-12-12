// Distinta di taglio di un progetto inox: un CSV unico con tutte le vetrine (per Excel: BOM, ';').
import { NextResponse } from 'next/server'
import { requireAccesso } from '@/lib/permessi'
import { getProgettoInox } from '@/actions/inox'
import { distintaProgetto, nomeFileDistinta } from '@/lib/inox/documenti'
import { nomeCliente } from '@/lib/inox/cliente'

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireAccesso('rilievo')
  const { id } = await params
  const dati = await getProgettoInox(id)
  if ('errore' in dati) return NextResponse.json({ errore: dati.errore }, { status: 404 })
  const csv = distintaProgetto(dati.vetrine)
  const nome = nomeFileDistinta(nomeCliente(dati.progetto.cliente_snapshot))
  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${nome.replace(/[^\x20-\x7E]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(nome)}`,
    },
  })
}
