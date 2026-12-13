// Stato dei PC che leggono i prezzi ESP (lettore-esp). Componente server: legge al caricamento della pagina.
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { getStatoLettoriEsp } from '@/lib/esp/coda'

export default async function LettoreEspStato() {
  let lettori: Awaited<ReturnType<typeof getStatoLettoriEsp>> = []
  let errore = false
  try { lettori = await getStatoLettoriEsp() } catch { errore = true }
  return (
    <Card>
      <CardHeader>
        <CardTitle>Lettore prezzi ESP</CardTitle>
        <CardDescription>
          I prezzi Edilsider si leggono dai PC dell&apos;ufficio. Basta che uno sia acceso: la riserva lavora solo quando il principale è spento.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {errore ? (
          <p className="text-sm text-rose-700">Stato dei PC non leggibile, riprova.</p>
        ) : lettori.length === 0 ? (
          <p className="text-sm text-gray-500">Nessun lettore installato.</p>
        ) : (
          <ul className="divide-y">
            {lettori.map(l => (
              <li key={l.nome} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
                <span className={`size-2.5 rounded-full ${l.problema ? 'bg-amber-500' : l.acceso ? 'bg-emerald-500' : 'bg-gray-300'}`} aria-hidden />
                <span className="font-medium">{l.nome}</span>
                <span className="text-gray-500">{l.priorita === 1 ? 'principale' : 'riserva'}</span>
                <span className={l.problema ? 'text-amber-700' : l.acceso ? 'text-emerald-700' : 'text-gray-500'}>{l.testo}</span>
                {l.versione && <span className="ml-auto text-xs text-gray-400">v{l.versione}</span>}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
