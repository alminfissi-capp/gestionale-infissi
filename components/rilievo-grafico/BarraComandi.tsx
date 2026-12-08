'use client'

// Barra del disegno come quella di FP PRO: gruppi con il nome sotto, icona e scritta per ogni
// comando. Prima si sceglie il comando (resta acceso), poi si toccano le zone.
import { useState, type ReactNode } from 'react'
import {
  AppWindow, ArrowLeftRight, Blinds, ChevronDown, Columns2, DoorOpen, Eraser, Frame, Grid3x3, Layers, MousePointer2,
  PanelRightClose, PanelRightOpen, PanelTopOpen, PenLine, Redo2, Rows2, Rows4, Shapes, Square, SquareDashed, Undo2,
} from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Input } from '@/components/ui/input'
import type { Comando } from '@/lib/rilievo-grafico/comandi'
import type { Verso } from '@/types/rilievo-grafico'

interface Props {
  comando: Comando
  onComando: (c: Comando) => void
  traccia: boolean
  onTraccia: () => void
  puoAnnullare: boolean
  puoRipetere: boolean
  onAnnulla: () => void
  onRipeti: () => void
  onForme: () => void
  pannelloAperto: boolean
  onPannello: () => void
}

function Gruppo({ nome, children }: { nome: string; children: ReactNode }) {
  return (
    <div className="flex shrink-0 flex-col border-r px-1 last:border-r-0">
      <div className="flex flex-1 items-start gap-0.5">{children}</div>
      <span className="pt-0.5 text-center text-[11px] text-muted-foreground">{nome}</span>
    </div>
  )
}

function Pulsante({ icona, testo, attivo, disabled, onClick, tendina }: {
  icona: ReactNode; testo: string; attivo?: boolean; disabled?: boolean; onClick: () => void
  /** Opzioni del comando (es. mano, numero di ante): si aprono con la freccetta */
  tendina?: ReactNode
}) {
  const base = `flex min-h-14 min-w-14 flex-col items-center justify-center gap-0.5 rounded-md px-1.5 text-xs leading-tight transition-colors disabled:opacity-40 ${
    attivo ? 'bg-primary text-primary-foreground' : 'hover:bg-accent active:bg-accent'}`
  if (!tendina) {
    return <button type="button" aria-pressed={attivo} className={base} disabled={disabled} onClick={onClick}>{icona}<span>{testo}</span></button>
  }
  return (
    <div className={`flex items-stretch rounded-md ${attivo ? 'bg-primary text-primary-foreground' : ''}`}>
      <button type="button" aria-pressed={attivo} className={`${base} rounded-r-none pr-0.5`} onClick={onClick}>{icona}<span>{testo}</span></button>
      <Popover>
        <PopoverTrigger asChild>
          <button type="button" aria-label={`Opzioni ${testo}`} className={`flex w-6 items-center justify-center rounded-r-md ${attivo ? '' : 'hover:bg-accent'}`}>
            <ChevronDown className="size-3.5" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-56 space-y-2 p-2">{tendina}</PopoverContent>
      </Popover>
    </div>
  )
}

/** Riga di scelte nella tendina: tocco = scelta + comando acceso */
function Scelte<T extends string | number>({ valori, attuale, nome, onScegli }: { valori: T[]; attuale: T; nome: (v: T) => string; onScegli: (v: T) => void }) {
  return (
    <div className="flex gap-1">
      {valori.map(v => (
        <button key={String(v)} type="button" onClick={() => onScegli(v)}
          className={`min-h-11 flex-1 rounded-md border px-2 text-sm ${v === attuale ? 'border-primary bg-primary/10 font-medium' : 'hover:bg-accent'}`}>
          {nome(v)}
        </button>
      ))}
    </div>
  )
}

const MANO = (m: 'sx' | 'dx') => (m === 'sx' ? 'Cerniere sx' : 'Cerniere dx')

export default function BarraComandi(p: Props) {
  const [manoBattente, setManoBattente] = useState<'sx' | 'dx'>('sx')
  const [manoAR, setManoAR] = useState<'sx' | 'dx'>('sx')
  const [nScorrevole, setNScorrevole] = useState(2)
  const [colonne, setColonne] = useState(2)
  const [righe, setRighe] = useState(2)
  const [passanti, setPassanti] = useState<Verso>('montante')
  const c = p.comando
  const icona = (I: typeof Square) => <I className="size-5" />
  /** Toccare il comando gia' acceso lo spegne (torna Seleziona) */
  const scegli = (nuovo: Comando, acceso: boolean) => p.onComando(acceso ? { tipo: 'seleziona' } : nuovo)
  const anta = (apertura: string) => c.tipo === 'anta' && c.apertura === apertura
  const riempie = (m: string | null) => c.tipo === 'riempi' && c.materiale === m
  const numero = (s: string, min: number) => Math.max(min, Math.min(20, Math.round(Number(s)) || min))

  return (
    <div className="flex overflow-x-auto rounded-lg border bg-muted/30 py-1 [scrollbar-width:thin]">
      <Gruppo nome="Struttura">
        <Pulsante icona={icona(Shapes)} testo="Forme" onClick={p.onForme} />
        <Pulsante icona={icona(MousePointer2)} testo="Seleziona" attivo={c.tipo === 'seleziona' && !p.traccia} onClick={() => p.onComando({ tipo: 'seleziona' })} />
      </Gruppo>
      <Gruppo nome="Modifica">
        <Pulsante icona={icona(Undo2)} testo="Annulla" disabled={!p.puoAnnullare} onClick={p.onAnnulla} />
        <Pulsante icona={icona(Redo2)} testo="Ripeti" disabled={!p.puoRipetere} onClick={p.onRipeti} />
        <Pulsante icona={icona(Eraser)} testo="Cancella" attivo={c.tipo === 'cancella'} onClick={() => scegli({ tipo: 'cancella' }, c.tipo === 'cancella')} />
      </Gruppo>
      <Gruppo nome="Macro">
        <Pulsante icona={icona(Frame)} testo="Telaio" attivo={c.tipo === 'telaio'} onClick={() => scegli({ tipo: 'telaio' }, c.tipo === 'telaio')} />
        <Pulsante icona={icona(Rows4)} testo="Ovaline/Doghe" attivo={riempie('doghe')} onClick={() => scegli({ tipo: 'riempi', materiale: 'doghe' }, riempie('doghe'))} />
        <Pulsante icona={icona(Blinds)} testo="Lamelle" attivo={riempie('lamelle')} onClick={() => scegli({ tipo: 'riempi', materiale: 'lamelle' }, riempie('lamelle'))} />
      </Gruppo>
      <Gruppo nome="Elementi">
        <Pulsante icona={icona(Columns2)} testo="Montante" attivo={c.tipo === 'montante'} onClick={() => scegli({ tipo: 'montante' }, c.tipo === 'montante')} />
        <Pulsante icona={icona(Rows2)} testo="Traverso" attivo={c.tipo === 'traverso'} onClick={() => scegli({ tipo: 'traverso' }, c.tipo === 'traverso')} />
        <Pulsante icona={icona(Grid3x3)} testo={`Griglia ${colonne}×${righe}`} attivo={c.tipo === 'griglia'}
          onClick={() => scegli({ tipo: 'griglia', colonne, righe, passanti }, c.tipo === 'griglia')}
          tendina={<>
            <div className="flex items-center gap-2 text-sm">
              <label className="flex items-center gap-1">Colonne <Input className="h-11 w-14" inputMode="numeric" value={colonne}
                onChange={e => { const n = numero(e.target.value, 1); setColonne(n); p.onComando({ tipo: 'griglia', colonne: n, righe, passanti }) }} /></label>
              <label className="flex items-center gap-1">Righe <Input className="h-11 w-14" inputMode="numeric" value={righe}
                onChange={e => { const n = numero(e.target.value, 1); setRighe(n); p.onComando({ tipo: 'griglia', colonne, righe: n, passanti }) }} /></label>
            </div>
            <p className="text-xs text-muted-foreground">Passanti (da parte a parte)</p>
            <Scelte valori={['montante', 'traverso'] as Verso[]} attuale={passanti} nome={v => (v === 'montante' ? 'Montanti' : 'Traversi')}
              onScegli={v => { setPassanti(v); p.onComando({ tipo: 'griglia', colonne, righe, passanti: v }) }} />
          </>} />
        <Pulsante icona={icona(PenLine)} testo="Traccia" attivo={p.traccia} onClick={p.onTraccia} />
      </Gruppo>
      <Gruppo nome="Ante">
        <Pulsante icona={icona(DoorOpen)} testo={`Battente ${manoBattente}`} attivo={anta('battente')}
          onClick={() => scegli({ tipo: 'anta', apertura: 'battente', numero: 1, mano: manoBattente }, anta('battente'))}
          tendina={<Scelte valori={['sx', 'dx'] as ('sx' | 'dx')[]} attuale={manoBattente} nome={MANO}
            onScegli={m => { setManoBattente(m); p.onComando({ tipo: 'anta', apertura: 'battente', numero: 1, mano: m }) }} />} />
        <Pulsante icona={icona(AppWindow)} testo={`Anta-ribalta ${manoAR}`} attivo={anta('anta_ribalta')}
          onClick={() => scegli({ tipo: 'anta', apertura: 'anta_ribalta', numero: 1, mano: manoAR }, anta('anta_ribalta'))}
          tendina={<Scelte valori={['sx', 'dx'] as ('sx' | 'dx')[]} attuale={manoAR} nome={MANO}
            onScegli={m => { setManoAR(m); p.onComando({ tipo: 'anta', apertura: 'anta_ribalta', numero: 1, mano: m }) }} />} />
        <Pulsante icona={icona(PanelTopOpen)} testo="Ribalta" attivo={anta('ribalta')}
          onClick={() => scegli({ tipo: 'anta', apertura: 'ribalta', numero: 1, mano: null }, anta('ribalta'))} />
        <Pulsante icona={icona(ArrowLeftRight)} testo={`Scorrevole ${nScorrevole}`} attivo={anta('scorrevole')}
          onClick={() => scegli({ tipo: 'anta', apertura: 'scorrevole', numero: nScorrevole, mano: null }, anta('scorrevole'))}
          tendina={<>
            <p className="text-xs text-muted-foreground">Numero di ante</p>
            <Scelte valori={[2, 3, 4]} attuale={nScorrevole} nome={n => String(n)}
              onScegli={n => { setNScorrevole(n); p.onComando({ tipo: 'anta', apertura: 'scorrevole', numero: n, mano: null }) }} />
          </>} />
      </Gruppo>
      <Gruppo nome="Riempimento">
        <Pulsante icona={icona(Square)} testo="Vetro" attivo={riempie('vetro')} onClick={() => scegli({ tipo: 'riempi', materiale: 'vetro' }, riempie('vetro'))} />
        <Pulsante icona={icona(Layers)} testo="Pannello" attivo={riempie('pannello')} onClick={() => scegli({ tipo: 'riempi', materiale: 'pannello' }, riempie('pannello'))} />
        <Pulsante icona={icona(SquareDashed)} testo="Vuota" attivo={riempie(null)} onClick={() => scegli({ tipo: 'riempi', materiale: null }, riempie(null))} />
      </Gruppo>
      <Gruppo nome="Gestione">
        <Pulsante icona={icona(p.pannelloAperto ? PanelRightClose : PanelRightOpen)} testo={p.pannelloAperto ? 'Chiudi pannello' : 'Pannello'} onClick={p.onPannello} />
      </Gruppo>
    </div>
  )
}

/** Cosa fa il prossimo tocco, scritto sopra il disegno */
export function descriviComando(c: Comando): string | null {
  switch (c.tipo) {
    case 'seleziona': return null
    case 'cancella': return 'Cancella: tocca un montante, un traverso, un\'anta o un telaio interno da togliere'
    case 'telaio': return 'Telaio: tocca il campo in cui mettere il telaio (o un\'anta per metterlo intorno)'
    case 'montante': return 'Montante: tocca la zona da dividere (va a metà, poi tocca la quota per la misura)'
    case 'traverso': return 'Traverso: tocca la zona da dividere (va a metà, poi tocca la quota per la misura)'
    case 'griglia': return `Griglia ${c.colonne}×${c.righe}: tocca la zona da dividere`
    case 'anta': return `${c.apertura === 'battente' ? 'Battente' : c.apertura === 'anta_ribalta' ? 'Anta-ribalta' : c.apertura === 'ribalta' ? 'Ribalta' : `Scorrevole ${c.numero} ante`}: tocca la zona (o un'anta da cambiare)`
    case 'riempi': return `${c.materiale === null ? 'Vuota' : c.materiale === 'vetro' ? 'Vetro' : c.materiale === 'pannello' ? 'Pannello' : c.materiale === 'doghe' ? 'Ovaline/Doghe' : 'Lamelle'}: tocca le zone da riempire`
  }
}
