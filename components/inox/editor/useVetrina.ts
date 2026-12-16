'use client'

// Stato dell'editor di una vetrina inox: progetto del motore (immutabile: ogni modifica fa una
// copia), cronologia Annulla/Ripeti di 100 passi come il programma originale, minuti, posizione,
// quantita' e salvataggio automatico sul server dopo 800 ms di quiete.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { salvaVetrina } from '@/actions/inox'
import { creaCodaSalvataggio } from '@/lib/inox/coda-salvataggio'
import { InoxEngine as E, type ProgettoInox } from '@/lib/inox/motore'
import type { MinutiFasi } from '@/types/inox'
import { cambiaMateriale as cambiaMaterialeProgetto } from '@/lib/inox/finitura'
import type { Finitura, Materiale } from '@/lib/inox/finiture'

const STORIA_MAX = 100
const RITARDO_SALVATAGGIO = 800

export type StatoSalvataggio = 'salvato' | 'salvataggio' | 'errore' | 'da salvare'

interface Storia { p: ProgettoInox; indietro: ProgettoInox[]; avanti: ProgettoInox[] }

export function useVetrina(iniziale: { id: string; progetto: unknown; minuti: Partial<MinutiFasi>; posizione: string; quantita: number; materiale: Materiale }) {
  const [storia, setStoria] = useState<Storia>(() => ({ p: E.migrate(iniziale.progetto), indietro: [], avanti: [] }))
  const [minuti, setMinutiStato] = useState<Partial<MinutiFasi>>(iniziale.minuti ?? {})
  const [posizione, setPosizioneStato] = useState(iniziale.posizione)
  const [quantita, setQuantitaStato] = useState(iniziale.quantita)
  const [materiale, setMaterialeStato] = useState<Materiale>(iniziale.materiale)
  const [versione, setVersione] = useState(0)
  const [stato, setStato] = useState<StatoSalvataggio>('salvato')
  // L'ultima modifica non salvata: la salva il timer, l'uscita dall'editor o la chiusura della pagina
  const [coda] = useState(() => creaCodaSalvataggio<Parameters<typeof salvaVetrina>[1]>(async dati => {
    setStato('salvataggio')
    const r = await salvaVetrina(iniziale.id, dati)
    if ('errore' in r) { setStato('errore'); toast.error(r.errore); return false }
    setStato(s => (s === 'salvataggio' ? 'salvato' : s))
    return true
  }))

  const toccato = useCallback(() => { setVersione(v => v + 1); setStato('da salvare') }, [])

  /** Modifica il progetto su una copia. storia=false durante un trascinamento (il passo si registra alla fine) */
  const modifica = useCallback((fn: (bozza: ProgettoInox) => void, opz: { storia?: boolean } = {}) => {
    setStoria(s => {
      const q = E.util.clone(s.p)
      fn(q)
      if (opz.storia === false) return { ...s, p: q }
      return { p: q, indietro: [...s.indietro.slice(-(STORIA_MAX - 1)), s.p], avanti: [] }
    })
    toccato()
  }, [toccato])

  /** Fine di un trascinamento: un solo passo di cronologia, dallo stato di partenza */
  const registraPasso = useCallback((partenza: ProgettoInox) => {
    setStoria(s => ({ ...s, indietro: [...s.indietro.slice(-(STORIA_MAX - 1)), partenza], avanti: [] }))
  }, [])

  // Il controllo "c'e' qualcosa?" sta fuori dall'updater: niente avvisi doppi, niente salvataggi a vuoto
  const annulla = useCallback(() => {
    if (storia.indietro.length === 0) { toast('Niente da annullare'); return }
    setStoria(s => (s.indietro.length === 0 ? s : { p: s.indietro[s.indietro.length - 1], indietro: s.indietro.slice(0, -1), avanti: [s.p, ...s.avanti] }))
    toccato()
  }, [storia.indietro.length, toccato])

  const ripeti = useCallback(() => {
    if (storia.avanti.length === 0) return
    setStoria(s => (s.avanti.length === 0 ? s : { p: s.avanti[0], indietro: [...s.indietro, s.p], avanti: s.avanti.slice(1) }))
    toccato()
  }, [storia.avanti.length, toccato])

  const setMinuti = useCallback((m: Partial<MinutiFasi>) => { setMinutiStato(m); toccato() }, [toccato])
  const setPosizione = useCallback((s: string) => { setPosizioneStato(s); toccato() }, [toccato])
  const setQuantita = useCallback((n: number) => { setQuantitaStato(n); toccato() }, [toccato])
  /** Cambio di materiale: ogni tubo prende la finitura di arrivo; la cronologia riparte (Annulla non mescola i materiali) */
  const cambiaMateriale = useCallback((m: Materiale, arrivo: Finitura) => {
    setStoria(s => { const q = E.util.clone(s.p); cambiaMaterialeProgetto(q, arrivo); return { p: q, indietro: [], avanti: [] } })
    setMaterialeStato(m)
    toccato()
  }, [toccato])

  // Salvataggio automatico dopo 800 ms di quiete
  useEffect(() => {
    if (versione === 0) return
    coda.metti({ progetto: storia.p, minuti, posizione, quantita: Math.max(1, Math.round(quantita) || 1), materiale })
    const t = setTimeout(() => void coda.svuota(), RITARDO_SALVATAGGIO)
    return () => clearTimeout(t)
  }, [versione, storia.p, minuti, posizione, quantita, materiale, coda])

  // Uscendo dall'editor (anche con Indietro, che non fa scattare beforeunload) si salva subito
  useEffect(() => {
    const salvaOra = () => void coda.svuota()
    window.addEventListener('pagehide', salvaOra)
    return () => { window.removeEventListener('pagehide', salvaOra); salvaOra() }
  }, [coda])

  // Avviso se si chiude la pagina con modifiche non salvate
  useEffect(() => {
    if (stato === 'salvato') return
    const avvisa = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', avvisa)
    return () => window.removeEventListener('beforeunload', avvisa)
  }, [stato])

  // Ctrl+Z / Ctrl+Y fuori dai campi
  useEffect(() => {
    const tasti = (e: KeyboardEvent) => {
      if (/INPUT|SELECT|TEXTAREA/.test((document.activeElement as HTMLElement | null)?.tagName ?? '')) return
      if (!(e.ctrlKey || e.metaKey)) return
      const k = e.key.toLowerCase()
      if (k === 'z') { e.preventDefault(); annulla() }
      if (k === 'y') { e.preventDefault(); ripeti() }
    }
    window.addEventListener('keydown', tasti)
    return () => window.removeEventListener('keydown', tasti)
  }, [annulla, ripeti])

  const calc = useMemo(() => E.calc(storia.p), [storia.p])

  return {
    p: storia.p, calc, minuti, posizione, quantita, stato, materiale,
    modifica, registraPasso, annulla, ripeti, setMinuti, setPosizione, setQuantita, cambiaMateriale,
    /** Salva subito l'ultima modifica (prima di lasciare l'editor) */
    salvaSubito: () => coda.svuota(),
    puoAnnullare: storia.indietro.length > 0, puoRipetere: storia.avanti.length > 0,
  }
}

export type Vetrina = ReturnType<typeof useVetrina>
