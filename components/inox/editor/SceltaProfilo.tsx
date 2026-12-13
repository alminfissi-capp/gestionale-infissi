'use client'

// Scelta di un tubo in progettazione: solo i profili dell'archivio del materiale della vetrina, scritti
// «40x20x2.S» (misura e finitura insieme). Un tubo gia' nella vetrina che non e' in archivio resta, segnato.
import { InoxEngine as E } from '@/lib/inox/motore'
import { etichettaTubo, FINITURE, materialeDi, type Finitura, type Materiale } from '@/lib/inox/finiture'

export interface Profilo { k: string; f: Finitura }

const ordine = ({ k, f }: Profilo) => { const c = E.CAT[k]; return c ? [c.sh === 'Q' ? 0 : 1, c.A, c.B, c.s, FINITURE.indexOf(f)] : [9, 0, 0, 0, 0] }
const confronta = (x: Profilo, y: Profilo) => { const a = ordine(x), b = ordine(y); for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0 }

/** Voci del menu: profili dell'archivio di quel materiale, quadri prima, per misura */
export function vociProfili(elenco: Set<string>, materiale: Materiale): Profilo[] {
  return [...elenco].map(x => { const [k, f] = x.split('|'); return { k, f: f as Finitura } })
    .filter(p => p.k in E.CAT && FINITURE.includes(p.f) && materialeDi(p.f) === materiale).sort(confronta)
}

export default function SceltaProfilo({ elenco, materiale, valore, onCambia, className = '', ...resto }: {
  elenco: Set<string>
  materiale: Materiale
  valore: Profilo | null
  onCambia: (p: Profilo) => void
  className?: string
  'aria-label'?: string
}) {
  const voci = vociProfili(elenco, materiale)
  const chiave = valore ? `${valore.k}|${valore.f}` : ''
  const fuori = valore && !elenco.has(chiave)
  const gruppi = (['Q', 'R'] as const).map(sh => ({ nome: sh === 'Q' ? 'Tubi quadri' : 'Tubi rettangolari', voci: voci.filter(v => E.CAT[v.k].sh === sh) }))
  return (
    <select value={chiave} className={`h-11 rounded-md border bg-background px-2 text-base ${className}`} {...resto}
      onChange={e => { const [k, f] = e.target.value.split('|'); if (k && f) onCambia({ k, f: f as Finitura }) }}>
      {!valore && <option value="">{voci.length ? 'Scegli un profilo' : 'Nessun profilo in archivio'}</option>}
      {fuori && <option value={chiave}>{etichettaTubo(valore.k, valore.f)} (non in archivio)</option>}
      {gruppi.filter(g => g.voci.length).map(g => (
        <optgroup key={g.nome} label={g.nome}>
          {g.voci.map(v => <option key={`${v.k}|${v.f}`} value={`${v.k}|${v.f}`}>{etichettaTubo(v.k, v.f)}</option>)}
        </optgroup>
      ))}
    </select>
  )
}
