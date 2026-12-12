'use client'

// Percentuali di un progetto inox (spese generali, utile, provvigione, spese varie): sopra quelle
// del profilo di calcolo, come la finestra Percentuali dei rilievi. Vuoto = valore del profilo.
import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import type { PercentualiCalcolo } from '@/lib/fppro/calcolo/tipi'

export const PERCENTUALI = [
  { chiave: 'spese_generali', etichetta: 'Spese generali' },
  { chiave: 'utile', etichetta: 'Utile' },
  { chiave: 'provvigione', etichetta: 'Provvigione' },
  { chiave: 'imballo', etichetta: 'Imballo' },
  { chiave: 'viaggio', etichetta: 'Viaggio' },
  { chiave: 'materiali_vari', etichetta: 'Materiali vari' },
  { chiave: 'altro', etichetta: 'Altro' },
] as const

const testoPercento = (v: number | undefined) => (v === undefined ? '' : String(Math.round(v * 10000) / 100))

export default function PercentualiProgetto({ aperta, onChiudi, iniziali, profilo, inCorso, onSalva }: {
  aperta: boolean
  onChiudi: () => void
  iniziali: PercentualiCalcolo
  /** Percentuali del profilo di calcolo: in grigio nei campi vuoti */
  profilo: PercentualiCalcolo
  inCorso: boolean
  onSalva: (p: PercentualiCalcolo) => void
}) {
  const [campi, setCampi] = useState<Record<string, string>>(() => Object.fromEntries(PERCENTUALI.map(p => [p.chiave, testoPercento(iniziali[p.chiave])])))
  const salva = () => {
    const out: PercentualiCalcolo = {}
    for (const { chiave } of PERCENTUALI) {
      const testo = (campi[chiave] ?? '').trim()
      const v = Number(testo.replace(',', '.'))
      if (testo !== '' && Number.isFinite(v)) out[chiave] = v / 100
    }
    onSalva(out)
  }
  return (
    <Dialog open={aperta} onOpenChange={o => { if (!o) onChiudi() }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Percentuali del progetto</DialogTitle>
          <DialogDescription>Valgono per tutte le vetrine del progetto. Vuoto = valore del profilo di calcolo (in grigio).</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {PERCENTUALI.map(p => (
            <label key={p.chiave} className="text-xs">{p.etichetta} (%)
              <Input inputMode="decimal" className="h-11 text-base" placeholder={testoPercento(profilo[p.chiave])} value={campi[p.chiave] ?? ''}
                onChange={e => setCampi({ ...campi, [p.chiave]: e.target.value })} />
            </label>
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" className="h-11" onClick={onChiudi}>Annulla</Button>
          <Button className="h-11" onClick={salva} disabled={inCorso}>
            {inCorso && <Loader2 className="mr-2 size-4 animate-spin" />}Salva
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
