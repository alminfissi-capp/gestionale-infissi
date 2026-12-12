'use client'

import { useState, useRef, useEffect } from 'react'
import { Plus, Camera, ImageIcon, FolderOpen, X, Loader2, TrendingUp } from 'lucide-react'
import { toast } from 'sonner'
import { getCurrentOrgId } from '@/actions/listini'
import { getIconePreventivo } from '@/actions/icone-preventivo'
import { getArchivioImmagini } from '@/actions/archivio-immagini'
import { createClient } from '@/lib/supabase/client'
import { resizeImage } from '@/lib/immagini'
import { copiaNelPreventivo } from '@/lib/archivio-immagini'
import DialogIcone, { type ImmagineScelta } from './DialogIcone'
import { calcolaTotaleRiga, formatEuro } from '@/lib/pricing'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import ScontoSelect from './ScontoSelect'
import type { ArticoloWizard } from '@/types/preventivo'
import type { ArchivioCategoriaConImmagini, IconaPreventivo } from '@/types/impostazioni'
import { arrotondaCent } from '@/lib/provvigione'

interface Props {
  aliquote: number[]
  initialValues?: ArticoloWizard
  isEditing?: boolean
  onAdd: (articolo: ArticoloWizard) => void
}

export default function FormVoceLibera({ aliquote, initialValues, isEditing, onAdd }: Props) {
  const [descrizione, setDescrizione] = useState(initialValues?.tipologia ?? '')
  const [prezzoUnitario, setPrezzoUnitario] = useState(initialValues?.prezzo_unitario != null ? String(arrotondaCent(initialValues.prezzo_unitario)) : '')
  const [costoAcquisto, setCostoAcquisto] = useState(initialValues?.costo_acquisto_unitario?.toString() ?? '')
  const [costoManodopera, setCostoManodopera] = useState(initialValues?.costo_posa?.toString() ?? '')
  const [larghezza, setLarghezza] = useState(initialValues?.larghezza_mm?.toString() ?? '')
  const [altezza, setAltezza] = useState(initialValues?.altezza_mm?.toString() ?? '')
  const [finitura, setFinitura] = useState(initialValues?.finitura_nome ?? '')
  // Le note (es. profili, colori e vetri importati da FP PRO) restano finche' non le cancella l'utente.
  const [note, setNote] = useState(initialValues?.note ?? '')
  const [quantita, setQuantita] = useState(initialValues?.quantita?.toString() ?? '1')
  const [sconto, setSconto] = useState(initialValues?.sconto_articolo ?? 0)
  const [aliquotaIva, setAliquotaIva] = useState<number | null>(initialValues?.aliquota_iva ?? null)
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(initialValues?.immagine_url ?? null)
  const [uploading, setUploading] = useState(false)
  // La libreria delle Impostazioni. Si carica qui e non via props: passarla
  // giu' per pagina -> shell -> wizard -> editor sarebbe una catena di quattro
  // componenti per un elenco di poche righe.
  const [icone, setIcone] = useState<IconaPreventivo[]>([])
  const [archivio, setArchivio] = useState<ArchivioCategoriaConImmagini[]>([])
  // Immagine presa da icone/archivio: al salvataggio della voce se ne fa una copia
  // nel bucket dei preventivi, cosi' il preventivo non dipende piu' dall'archivio.
  const [daCopiare, setDaCopiare] = useState<string | null>(null)

  useEffect(() => {
    let vivo = true
    getIconePreventivo()
      .then((r) => { if (vivo) setIcone(r) })
      .catch(() => { /* offline o senza permessi: si resta senza icone */ })
    getArchivioImmagini()
      .then((r) => { if (vivo) setArchivio(r) })
      .catch(() => { /* offline o senza permessi: si resta senza archivio */ })
    return () => { vivo = false }
  }, [])

  const inputCameraRef = useRef<HTMLInputElement>(null)
  const inputGalleriaRef = useRef<HTMLInputElement>(null)
  const inputFileRef = useRef<HTMLInputElement>(null)

  const prezzo = parseFloat(prezzoUnitario) || 0
  const qty = Math.max(1, parseInt(quantita) || 1)
  const totaleRiga = calcolaTotaleRiga(prezzo, qty, sconto)

  const handleFileSelect = (file: File) => {
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl)
    setImageFile(file)
    setDaCopiare(null)
    setImagePreviewUrl(URL.createObjectURL(file))
  }

  /**
   * Icona o immagine dell'archivio: per ora si mostra l'originale, al salvataggio
   * della voce se ne fa una copia (il preventivo e' un documento a se'). Il nome
   * finisce nella descrizione solo se e' ancora vuota, per non cancellare
   * quello che l'utente ha gia' scritto.
   */
  const handleSelectIcona = (immagine: ImmagineScelta) => {
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl)
    setImageFile(null)
    setDaCopiare(immagine.url)
    setImagePreviewUrl(immagine.url)
    setDescrizione((d) => (d.trim() ? d : immagine.nome))
  }

  const handleRemoveImage = () => {
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl)
    setImageFile(null)
    setDaCopiare(null)
    setImagePreviewUrl(null)
    if (inputCameraRef.current) inputCameraRef.current.value = ''
    if (inputGalleriaRef.current) inputGalleriaRef.current.value = ''
    if (inputFileRef.current) inputFileRef.current.value = ''
  }

  const canAdd = descrizione.trim().length > 0 && prezzo > 0 && qty > 0

  const handleAdd = async () => {
    if (!canAdd) return
    setUploading(true)
    try {
      let immagineUrl: string | null = null
      if (imageFile) {
        // Nuovo file selezionato → carica e usa il nuovo URL
        const blob = await resizeImage(imageFile, 600)
        const orgId = await getCurrentOrgId()
        const supabase = createClient()
        const fileName = `${orgId}/${crypto.randomUUID()}.webp`
        const { error } = await supabase.storage
          .from('preventivi-allegati')
          .upload(fileName, blob, { contentType: 'image/webp', upsert: false })
        if (error) throw error
        const { data: { publicUrl } } = supabase.storage
          .from('preventivi-allegati')
          .getPublicUrl(fileName)
        immagineUrl = publicUrl
      } else if (daCopiare && daCopiare === imagePreviewUrl) {
        // Da icone/archivio → copia nel preventivo: cambiare l'archivio non lo tocchera'
        immagineUrl = await copiaNelPreventivo(daCopiare, await getCurrentOrgId())
      } else {
        // Nessun nuovo file → mantieni l'URL esistente (null se l'utente l'ha rimossa)
        immagineUrl = imagePreviewUrl
      }

      const articolo: ArticoloWizard = {
        tempId: isEditing && initialValues ? initialValues.tempId : crypto.randomUUID(),
        tipo: 'libera',
        listino_id: null,
        listino_libero_id: null,
        prodotto_id: null,
        accessori_selezionati: null,
        accessori_griglia: null,
        tipologia: descrizione.trim(),
        categoria_nome: null,
        // Facoltative: se le scrivi finiscono nelle colonne L/A e Finitura del
        // preventivo che vede il cliente, se le lasci vuote restano NULL e le
        // colonne mostrano il trattino di sempre.
        larghezza_mm: parseInt(larghezza) || null,
        altezza_mm: parseInt(altezza) || null,
        larghezza_listino_mm: null,
        altezza_listino_mm: null,
        misura_arrotondata: false,
        finitura_nome: finitura.trim() || null,
        finitura_aumento: 0,
        finitura_aumento_euro: 0,
        immagine_url: immagineUrl,
        note: note.trim() ? note : null,
        quantita: qty,
        prezzo_base: null,
        prezzo_unitario: prezzo,
        sconto_articolo: sconto,
        prezzo_totale_riga: totaleRiga,
        costo_acquisto_unitario: parseFloat(costoAcquisto) || 0,
        costo_posa: parseFloat(costoManodopera) || 0,
        aliquota_iva: aliquotaIva,
        ordine: 0,
        bypass_calcolo: false,
        costo_prodotto_bypass: null,
        modalita_prezzo_bypass: null,
        percentuale_utile_bypass: null,
        // Riga nata da FP PRO: modificando prezzo o descrizione resta il legame con la struttura.
        config_fppro: isEditing ? initialValues?.config_fppro ?? null : null,
        // Riga nata da una vetrina inox: il calcolo resta (costi e utile del Report interno).
        config_inox: isEditing ? initialValues?.config_inox ?? null : null,
      }

      onAdd(articolo)

      // Reset
      setDescrizione('')
      setLarghezza('')
      setAltezza('')
      setFinitura('')
      setNote('')
      setPrezzoUnitario('')
      setCostoAcquisto('')
      setCostoManodopera('')
      setQuantita('1')
      setSconto(0)
      setAliquotaIva(null)
      handleRemoveImage()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Errore durante l\'aggiunta')
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="rounded-lg border bg-white p-4 space-y-4">
      <p className="text-sm font-semibold text-gray-700">Aggiungi voce libera</p>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2 space-y-1.5">
          <Label>Descrizione</Label>
          <textarea
            placeholder="es. Lavorazione speciale, Accessorio, Servizio..."
            value={descrizione}
            onChange={(e) => setDescrizione(e.target.value)}
            rows={3}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 resize-y min-h-[72px]"
          />
        </div>

        <div className="space-y-1.5">
          <Label>Larghezza (mm)</Label>
          <Input
            type="number"
            min={0}
            step={1}
            placeholder="facoltativa"
            value={larghezza}
            onChange={(e) => setLarghezza(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label>Altezza (mm)</Label>
          <Input
            type="number"
            min={0}
            step={1}
            placeholder="facoltativa"
            value={altezza}
            onChange={(e) => setAltezza(e.target.value)}
          />
        </div>

        <div className="sm:col-span-2 space-y-1.5">
          <Label>Finitura</Label>
          <Input
            placeholder="facoltativa — es. Bianco RAL 9010, Noce"
            value={finitura}
            onChange={(e) => setFinitura(e.target.value)}
          />
        </div>

        <div className="sm:col-span-2 space-y-1.5">
          <Label>Note</Label>
          <textarea
            placeholder="facoltative"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 resize-y min-h-[72px]"
          />
        </div>

        <div className="space-y-1.5">
          <Label>Prezzo unitario (€)</Label>
          <Input
            type="number"
            min={0}
            step={0.01}
            placeholder="es. 150.00"
            value={prezzoUnitario}
            onChange={(e) => setPrezzoUnitario(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label>Costo acquisto (€)</Label>
          <Input
            type="number"
            min={0}
            step={0.01}
            placeholder="es. 80.00"
            value={costoAcquisto}
            onChange={(e) => setCostoAcquisto(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label>Mano d&apos;opera (€)</Label>
          <Input
            type="number"
            min={0}
            step={0.01}
            placeholder="es. 30.00"
            value={costoManodopera}
            onChange={(e) => setCostoManodopera(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label>Quantità</Label>
          <Input
            type="number"
            min={1}
            value={quantita}
            onChange={(e) => setQuantita(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label>Sconto</Label>
          <ScontoSelect value={sconto} onChange={setSconto} max={50} />
        </div>

        {aliquote.length > 0 && (
          <div className="space-y-1.5">
            <Label>IVA</Label>
            <Select
              value={aliquotaIva != null ? aliquotaIva.toString() : 'none'}
              onValueChange={(v) => setAliquotaIva(v === 'none' ? null : parseFloat(v))}
            >
              <SelectTrigger>
                <SelectValue placeholder="—" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">—</SelectItem>
                {aliquote.map((a) => (
                  <SelectItem key={a} value={a.toString()}>{a}%</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        {/* Image picker */}
        <div className="space-y-1.5">
          <Label>Immagine (opzionale)</Label>
          {imagePreviewUrl ? (
            <div className="flex items-center gap-2">
              { }
              <img
                src={imagePreviewUrl}
                alt="Anteprima"
                // `contain` come nella stampa: l'anteprima deve mostrare quello
                // che finira' nel PDF, non una versione tagliata.
                style={{ width: 80, height: 60, objectFit: 'contain', borderRadius: 4, border: '1px solid #e5e7eb', background: '#f9fafb' }}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-gray-400 hover:text-red-500"
                onClick={handleRemoveImage}
              >
                <X className="h-3.5 w-3.5" />
              </Button>
              <DialogIcone
                icone={icone}
                archivio={archivio}
                urlSelezionato={imagePreviewUrl}
                onSelect={handleSelectIcona}
              />
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => inputCameraRef.current?.click()}
              >
                <Camera className="h-3.5 w-3.5" />
                Fotocamera
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => inputGalleriaRef.current?.click()}
              >
                <ImageIcon className="h-3.5 w-3.5" />
                Galleria
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => inputFileRef.current?.click()}
              >
                <FolderOpen className="h-3.5 w-3.5" />
                File
              </Button>
              <DialogIcone
                icone={icone}
                archivio={archivio}
                urlSelezionato={imagePreviewUrl}
                onSelect={handleSelectIcona}
              />
            </div>
          )}
          {/* Hidden file inputs */}
          <input
            ref={inputCameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFileSelect(f) }}
          />
          <input
            ref={inputGalleriaRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFileSelect(f) }}
          />
          <input
            ref={inputFileRef}
            type="file"
            className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFileSelect(f) }}
          />
        </div>
      </div>

      {/* Preview prezzo real-time */}
      {prezzo > 0 && (
        <div className="flex items-center justify-end gap-4 p-3 rounded-md bg-blue-50 text-sm">
          <span className="text-gray-700">
            Unitario: <strong>€ {formatEuro(prezzo)}</strong>
          </span>
          <span className="text-blue-800 font-semibold">
            Totale riga: € {formatEuro(totaleRiga)}
          </span>
        </div>
      )}

      {/* Preview costi interni */}
      {prezzo > 0 && (parseFloat(costoAcquisto) > 0 || parseFloat(costoManodopera) > 0) && (
        (() => {
          const costoAcqUnit = parseFloat(costoAcquisto) || 0
          const posaUnit = parseFloat(costoManodopera) || 0
          const costoTot = (costoAcqUnit + posaUnit) * qty
          const utile = totaleRiga - costoTot
          const percUtile = costoTot > 0 ? (utile / costoTot) * 100 : null
          return (
            <div className="flex items-center gap-3 p-3 rounded-md bg-amber-50 border border-amber-200 text-xs flex-wrap">
              <TrendingUp className="h-3.5 w-3.5 text-amber-600 shrink-0" />
              <span className="text-amber-800 font-medium">Interno:</span>
              <span className="text-gray-600">Acq: <strong>€ {formatEuro(costoAcqUnit)}</strong>/pz</span>
              {posaUnit > 0 && <span className="text-gray-600">M.O.: <strong>€ {formatEuro(posaUnit)}</strong>/pz</span>}
              <span className="text-gray-600">Costo tot: <strong>€ {formatEuro(costoTot)}</strong></span>
              <span className={`font-semibold ml-auto ${utile >= 0 ? 'text-green-700' : 'text-red-600'}`}>
                Utile: € {formatEuro(utile)}
                {percUtile !== null && (
                  <span className="ml-1 font-normal opacity-80">({percUtile.toFixed(1).replace('.', ',')}%)</span>
                )}
              </span>
            </div>
          )
        })()
      )}

      <Button onClick={handleAdd} disabled={!canAdd || uploading} className="w-full sm:w-auto">
        {uploading ? (
          <Loader2 className="h-4 w-4 mr-1 animate-spin" />
        ) : (
          <Plus className="h-4 w-4 mr-1" />
        )}
        {isEditing ? 'Aggiorna voce libera' : 'Aggiungi voce libera'}
      </Button>
    </div>
  )
}
