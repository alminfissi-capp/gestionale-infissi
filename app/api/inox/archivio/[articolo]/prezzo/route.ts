// Prezzo ESP di un articolo dell'archivio inox. Route e non server action: le server action dal browser
// passano una alla volta, quindi con ESP lento (fino a 90 s) l'aggiornamento "3 alla volta" sarebbe in fila
// e bloccherebbe ogni altra modifica della pagina. Le fetch invece partono insieme.
import { NextResponse } from 'next/server'
import { aggiornaPrezzoArticoloInox } from '@/actions/inox-archivio'

export const maxDuration = 120

export async function POST(_req: Request, { params }: { params: Promise<{ articolo: string }> }) {
  const { articolo } = await params
  const r = await aggiornaPrezzoArticoloInox(articolo)
  if ('errore' in r) return NextResponse.json(r, { status: 400 })
  return NextResponse.json(r)
}
