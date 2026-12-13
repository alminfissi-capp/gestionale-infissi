// Estratto scadenze da stampare (A4 orizzontale, «Salva come PDF» del browser).
// Spec docs/superpowers/specs/2026-12-13-estratto-scadenze-design.md
import type { Metadata } from 'next'
import { requireAccesso } from '@/lib/permessi'
import { getSettings, getLogoSignedUrl } from '@/actions/impostazioni'
import { oggiRoma } from '@/lib/fic/stato-pagamento'
import { leggiFiltri, nomeFileEstratto, totaliEstratto } from '@/lib/estratto-scadenze'
import { getEstrattoScadenze, urlAllegati } from '@/lib/estratto-scadenze-db'
import EstrattoScadenzeStampa from '@/components/commesse/EstrattoScadenzeStampa'

interface Props { searchParams: Promise<Record<string, string | string[] | undefined>> }

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  // Il titolo diventa il nome proposto da «Salva come PDF»
  return { title: nomeFileEstratto(leggiFiltri(await searchParams, oggiRoma())) }
}

export default async function EstrattoScadenzePage({ searchParams }: Props) {
  await requireAccesso('commesse')
  const filtri = leggiFiltri(await searchParams, oggiRoma())
  const [righe, settings] = await Promise.all([getEstrattoScadenze(filtri), getSettings()])
  const [allegati, logoUrl] = await Promise.all([
    urlAllegati(righe.flatMap(r => (r.allegato ? [r.allegato] : []))),
    settings?.logo_url ? getLogoSignedUrl(settings.logo_url) : Promise.resolve(null),
  ])
  return <EstrattoScadenzeStampa righe={righe} totali={totaliEstratto(righe)} filtri={filtri} allegati={allegati} settings={settings} logoUrl={logoUrl} />
}
