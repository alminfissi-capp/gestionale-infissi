'use client'

// Trasmittanze del rilievo: Ug, basso emissivo, canalina calda e zona per tutto il rilievo,
// vetro diverso sulla singola voce, Uw o motivi di blocco per voce, stampa dei certificati.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Loader2, Printer } from 'lucide-react'
import PulsanteIndietro from '@/components/layout/PulsanteIndietro'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { emettiCertificati, salvaParametriTrasmittanza, salvaTrasmittanzaVoce, type DatiTrasmittanze, type VoceTrasmittanza } from '@/actions/trasmittanza'
import { leggiUg } from '@/lib/fppro/trasmittanza/formula'
import { ZONE, esitoLimite, type Zona } from '@/lib/fppro/trasmittanza/limiti'
import { parametriUguali } from '@/lib/fppro/trasmittanza/parametri'
import { nomeCliente } from './ElencoRilievi'

const due = (n: number) => n.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const testoUg = (ug: number | undefined) => (ug === undefined ? '' : String(ug).replace('.', ','))

function Spunta({ id, label, checked, onChange }: { id: string; label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label htmlFor={id} className="flex items-center gap-2 text-sm">
      <Checkbox id={id} checked={checked} onCheckedChange={v => onChange(v === true)} />{label}
    </label>
  )
}

function FinestraVetroVoce({ voce, onChiudi }: { voce: VoceTrasmittanza; onChiudi: () => void }) {
  const router = useRouter()
  const [ug, setUg] = useState(testoUg(voce.override?.ug ?? voce.parametri?.ug))
  const [basso, setBasso] = useState(voce.override?.bassoEmissivo ?? voce.parametri?.bassoEmissivo ?? false)
  const [canalina, setCanalina] = useState(voce.override?.canalinaCalda ?? voce.parametri?.canalinaCalda ?? false)
  const [inCorso, setInCorso] = useState(false)
  const salva = async (valori: { ug: number; bassoEmissivo: boolean; canalinaCalda: boolean } | null) => {
    setInCorso(true)
    try {
      const r = await salvaTrasmittanzaVoce(voce.id, valori)
      if ('errore' in r) { toast.error(r.errore); return }
      router.refresh()
      onChiudi()
    } finally {
      setInCorso(false)
    }
  }
  const valore = leggiUg(ug)
  return (
    <Dialog open onOpenChange={a => !a && onChiudi()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Vetro diverso · voce {voce.numero}</DialogTitle>
          <DialogDescription>{voce.descrizione}. Vale solo per questa voce, al posto del vetro del rilievo.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <label className="block text-sm">Ug della vetrocamera (W/m²K)
            <Input className="mt-1 w-32" inputMode="decimal" value={ug} onChange={e => setUg(e.target.value)} />
          </label>
          {ug.trim() !== '' && valore === null && <p className="text-sm text-red-700">Ug non valido: scrivere un numero fra 0,3 e 6, es. 1,1</p>}
          <Spunta id="voce-basso" label="Vetro basso emissivo" checked={basso} onChange={setBasso} />
          <Spunta id="voce-canalina" label="Canalina calda (bordo caldo)" checked={canalina} onChange={setCanalina} />
        </div>
        <DialogFooter className="gap-2">
          {voce.override && <Button variant="outline" disabled={inCorso} onClick={() => void salva(null)}>Come il rilievo</Button>}
          <Button disabled={inCorso || valore === null} onClick={() => valore !== null && void salva({ ug: valore, bassoEmissivo: basso, canalinaCalda: canalina })}>
            {inCorso && <Loader2 className="mr-2 size-4 animate-spin" />}Salva
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default function Trasmittanze({ rilievoId, dati }: { rilievoId: string; dati: DatiTrasmittanze }) {
  const router = useRouter()
  const p = dati.parametri
  const [ug, setUg] = useState(testoUg(p.ug))
  const [basso, setBasso] = useState(p.bassoEmissivo ?? false)
  const [canalina, setCanalina] = useState(p.canalinaCalda ?? false)
  const [comune, setComune] = useState(p.comune ?? '')
  const [zona, setZona] = useState<Zona | ''>(p.zona ?? '')
  const [inCorso, setInCorso] = useState<'salva' | 'stampa' | null>(null)
  const [voceAperta, setVoceAperta] = useState<VoceTrasmittanza | null>(null)

  const valoreUg = leggiUg(ug)
  // Limite ed esito a video dai valori SALVATI: sono quelli che andranno nel certificato.
  const zonaUsata = dati.zona
  const modulo = {
    ...(valoreUg !== null ? { ug: valoreUg } : {}), bassoEmissivo: basso, canalinaCalda: canalina,
    ...(comune.trim() ? { comune: comune.trim() } : {}), ...(zona ? { zona } : {}),
  }
  const modificato = !parametriUguali(dati.parametri, modulo) || (ug.trim() !== '' && valoreUg === null)
  const inVerifica = !dati.stampa.attiva
  const vociFp = dati.voci.filter(v => v.fp)
  const nonComprese = dati.voci.filter(v => !v.fp)

  const salva = async () => {
    if (ug.trim() !== '' && valoreUg === null) { toast.error('Ug non valido: scrivere un numero fra 0,3 e 6, es. 1,1'); return }
    setInCorso('salva')
    try {
      const r = await salvaParametriTrasmittanza(rilievoId, modulo)
      if ('errore' in r) { toast.error(r.errore); return }
      toast.success('Salvato')
      router.refresh()
    } finally {
      setInCorso(null)
    }
  }

  const stampa = async () => {
    setInCorso('stampa')
    try {
      const r = await emettiCertificati(rilievoId)
      if ('errore' in r) { toast.error(r.errore); return }
      window.open(`/rilievo/${rilievoId}/trasmittanze?c=${r.id}`, '_blank')
    } finally {
      setInCorso(null)
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4">
      <PulsanteIndietro fallback={`/rilievo/calcolo/${rilievoId}`} />
      <div>
        <h1 className="text-xl font-semibold">Trasmittanze · {nomeCliente(dati.cliente) || 'Senza nome'}</h1>
        {dati.cliente.cantiere && <p className="text-sm text-muted-foreground">{dati.cliente.cantiere}</p>}
        <p className="text-xs text-muted-foreground">Calcolo come FP PRO secondo UNI EN ISO 10077-1. Solo le voci da struttura FP PRO.</p>
      </div>

      <section className="space-y-3 rounded-lg border p-3">
        <h2 className="font-medium">Vetro e zona del rilievo</h2>
        <div className="flex flex-wrap items-end gap-4">
          <label className="text-sm">Ug della vetrocamera (W/m²K)
            <Input className="mt-1 w-32" inputMode="decimal" placeholder="es. 1,1" value={ug} onChange={e => setUg(e.target.value)} />
          </label>
          <div className="space-y-2 pb-1">
            <Spunta id="ril-basso" label="Vetro basso emissivo" checked={basso} onChange={setBasso} />
            <Spunta id="ril-canalina" label="Canalina calda (bordo caldo)" checked={canalina} onChange={setCanalina} />
          </div>
          <label className="text-sm">Comune del cantiere
            <Input className="mt-1 w-48" value={comune} placeholder={dati.cliente.citta ?? ''} onChange={e => setComune(e.target.value)} />
            {!comune && dati.cliente.citta && (
              <button type="button" className="block text-xs text-blue-700 underline" onClick={() => setComune(dati.cliente.citta ?? '')}>
                Usa la città della scheda cliente ({dati.cliente.citta}) se è il cantiere
              </button>
            )}
          </label>
          <label className="text-sm">Zona climatica
            <select className="mt-1 block h-10 rounded-md border bg-background px-2" value={zona} onChange={e => setZona(e.target.value as Zona | '')}>
              <option value="">{p.comune && dati.zonaProposta ? `Dal comune (${dati.zonaProposta})` : 'Scegli'}</option>
              {ZONE.map(z => <option key={z} value={z}>{z}</option>)}
            </select>
          </label>
          <Button onClick={() => void salva()} disabled={inCorso !== null}>
            {inCorso === 'salva' && <Loader2 className="mr-2 size-4 animate-spin" />}Salva e ricalcola
          </Button>
        </div>
        {ug.trim() !== '' && valoreUg === null && <p className="text-sm text-red-700">Ug non valido: scrivere un numero fra 0,3 e 6, es. 1,1</p>}
        {p.comune && !dati.zonaProposta && !p.zona && <p className="text-sm text-amber-700">Comune non trovato nella tabella di FP PRO: scegliere la zona a mano.</p>}
        {modificato && <p className="text-sm text-amber-700">Modifiche non salvate: premere &quot;Salva e ricalcola&quot;.</p>}
      </section>

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left">
            <tr><th className="p-2">N.</th><th className="p-2">Voce</th><th className="p-2">L × H</th><th className="p-2">Q.tà</th><th className="p-2">Uw</th><th className="p-2" /></tr>
          </thead>
          <tbody>
            {vociFp.map(v => {
              const e = v.esito
              const limite = e?.ok && zonaUsata ? esitoLimite(e.uw, zonaUsata) : null
              return (
                <tr key={v.id} className="border-t align-top">
                  <td className="p-2">{v.numero}</td>
                  <td className="p-2">
                    <div>{v.descrizione}</div>
                    {v.serie && <div className="text-xs text-muted-foreground">{v.serie}</div>}
                    {v.override && <div className="text-xs text-blue-700">Vetro diverso: Ug {testoUg(v.override.ug ?? v.parametri?.ug)}</div>}
                    {e && !e.ok && <ul className="mt-1 list-disc pl-4 text-xs text-red-700">{e.motivi.map(m => <li key={m}>{m}</li>)}</ul>}
                    {e?.ok && e.avvisi.length > 0 && <ul className="mt-1 list-disc pl-4 text-xs text-amber-700">{e.avvisi.map(m => <li key={m}>{m}</li>)}</ul>}
                  </td>
                  <td className="whitespace-nowrap p-2">{v.L} × {v.H}</td>
                  <td className="p-2">{v.quantita}</td>
                  <td className="whitespace-nowrap p-2">
                    {e?.ok ? (
                      <>
                        <span className="font-semibold">{due(e.uw)}</span> W/m²K
                        {inVerifica && <div className="text-xs text-amber-700">in verifica: non comunicarlo ancora</div>}
                        {limite && (
                          <div className={limite.rispettato ? 'text-xs text-green-700' : 'text-xs text-red-700'}>
                            limite {zonaUsata} {due(limite.limite)}: {limite.rispettato ? 'rispettato' : 'NON rispettato'}
                          </div>
                        )}
                      </>
                    ) : <span className="text-red-700">bloccata</span>}
                  </td>
                  <td className="p-2"><Button variant="outline" size="sm" onClick={() => setVoceAperta(v)}>Vetro diverso</Button></td>
                </tr>
              )
            })}
            {vociFp.length === 0 && <tr><td className="p-3 text-muted-foreground" colSpan={6}>Nessuna voce da struttura FP PRO in questo rilievo.</td></tr>}
          </tbody>
        </table>
      </div>

      {nonComprese.length > 0 && (
        <section className="rounded-lg border p-3 text-sm">
          <h2 className="font-medium">Non comprese nei certificati</h2>
          <p className="text-xs text-muted-foreground">Oscuranti (persiane e scuri, senza vetro), voci disegnate o non da struttura FP PRO.</p>
          <ul className="mt-1 list-disc pl-4">{nonComprese.map(v => <li key={v.id}>{v.numero}. {v.descrizione}{v.oscurante && <span className="text-muted-foreground"> — oscurante</span>}</li>)}</ul>
        </section>
      )}

      <section className="space-y-2">
        <Button className="h-11 gap-2" disabled={!dati.stampa.attiva || dati.stampa.motivi.length > 0 || modificato || inCorso !== null} onClick={() => void stampa()}>
          {inCorso === 'stampa' ? <Loader2 className="size-4 animate-spin" /> : <Printer className="size-4" />}Stampa certificati
        </Button>
        {modificato && <p className="text-sm text-amber-700">Salvare le modifiche prima di stampare.</p>}
        {dati.stampa.motivi.length > 0 && <ul className="list-disc pl-4 text-sm text-amber-700">{dati.stampa.motivi.map(m => <li key={m}>{m}</li>)}</ul>}
      </section>

      {voceAperta && <FinestraVetroVoce key={voceAperta.id} voce={voceAperta} onChiudi={() => setVoceAperta(null)} />}
    </div>
  )
}
