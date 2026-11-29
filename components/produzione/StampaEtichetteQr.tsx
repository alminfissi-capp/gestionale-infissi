'use client'

import { useState } from 'react'
import { Printer } from 'lucide-react'
import { Button } from '@/components/ui/button'
import PulsanteIndietro from '@/components/layout/PulsanteIndietro'
import { cssStampaEtichette } from '@/lib/qr-commessa'

type Props = { commessaId: string; svg: string; numero: string; cliente: string }

type Modo = 'singola' | 'a4'
type Grandezza = 'piccola' | 'media'

const LATO_MM: Record<Grandezza, number> = { piccola: 40, media: 60 }

/**
 * Etichette col QR della commessa da attaccare sul serramento.
 *
 * Il formato non e' fisso: "Etichetta singola" non dichiara la carta, quindi
 * comanda la stampante scelta (una stampante di etichette riempie l'etichetta,
 * su A4 viene grande). "Foglio A4" riempie un foglio di etichette uguali da
 * ritagliare o da stampare su fogli adesivi. Le copie si scelgono nella
 * finestra di stampa.
 */
export default function StampaEtichetteQr({ commessaId, svg, numero, cliente }: Props) {
  const [modo, setModo] = useState<Modo>('singola')
  const [grandezza, setGrandezza] = useState<Grandezza>('media')
  const lato = LATO_MM[grandezza]
  // Celle che entrano in un A4 con 8 mm di margine (194 x 281 mm utili).
  const perRiga = Math.floor(194 / lato)
  const perColonna = Math.floor(281 / (lato + 12))
  const celle = perRiga * perColonna

  const scelta = (attivo: boolean) => (attivo ? 'default' : 'outline') as 'default' | 'outline'

  return (
    <>
      <style>{cssStampaEtichette(modo)}</style>

      <div className="flex flex-wrap items-center gap-2 border-b border-gray-200 bg-gray-50 p-3 print:hidden">
        <PulsanteIndietro fallback={`/produzione/${commessaId}`} />
        <div className="flex gap-1">
          <Button size="sm" variant={scelta(modo === 'singola')} onClick={() => setModo('singola')}>
            Etichetta singola
          </Button>
          <Button size="sm" variant={scelta(modo === 'a4')} onClick={() => setModo('a4')}>
            Foglio A4 da ritagliare
          </Button>
        </div>
        {modo === 'a4' && (
          <div className="flex gap-1">
            <Button size="sm" variant={scelta(grandezza === 'piccola')} onClick={() => setGrandezza('piccola')}>
              Piccole (4 cm)
            </Button>
            <Button size="sm" variant={scelta(grandezza === 'media')} onClick={() => setGrandezza('media')}>
              Medie (6 cm)
            </Button>
          </div>
        )}
        <Button size="sm" className="ml-auto gap-2" onClick={() => window.print()}>
          <Printer className="h-4 w-4" /> Stampa
        </Button>
        <p className="w-full text-xs text-gray-500">
          {modo === 'singola'
            ? "L'etichetta si adatta alla carta della stampante che scegli. Le copie si impostano nella finestra di stampa."
            : `${celle} etichette per foglio, con le linee di taglio.`}
        </p>
      </div>

      {modo === 'singola' ? (
        <div className="etichetta-qr flex h-[calc(100vh-6rem)] flex-col items-center justify-center gap-[2vmin] overflow-hidden p-[3vmin] print:h-screen">
          <div className="aspect-square h-[70vmin] max-h-[75%] [&_svg]:h-full [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
          <p className="text-center text-[7vmin] font-bold leading-none text-black">{numero}</p>
          <p className="text-center text-[4.5vmin] leading-none text-black">{cliente}</p>
        </div>
      ) : (
        <div
          className="grid justify-center gap-0 p-4 print:p-0"
          style={{ gridTemplateColumns: `repeat(${perRiga}, ${lato}mm)` }}
        >
          {Array.from({ length: celle }, (_, i) => (
            <div
              key={i}
              className="etichetta-qr flex flex-col items-center justify-center border border-dashed border-gray-300 p-[2mm] text-black"
              style={{ width: `${lato}mm`, height: `${lato + 12}mm`, breakInside: 'avoid' }}
            >
              <div
                className="[&_svg]:h-full [&_svg]:w-full"
                style={{ width: `${lato - 6}mm`, height: `${lato - 6}mm` }}
                dangerouslySetInnerHTML={{ __html: svg }}
              />
              <p className="mt-[1mm] text-center text-[3.2mm] font-bold leading-tight">{numero}</p>
              <p className="w-full truncate text-center text-[2.6mm] leading-tight">{cliente}</p>
            </div>
          ))}
        </div>
      )}
    </>
  )
}
