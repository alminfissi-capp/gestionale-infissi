import { toast } from 'sonner'

/**
 * Condivide un PDF col pannello di sistema (telefono: WhatsApp, Telegram, ...;
 * Windows: il pannello "Condividi" con WhatsApp Desktop se installato).
 *
 * Il pannello si apre solo subito dopo un tocco: se la generazione del PDF ha
 * impiegato troppo il browser lo rifiuta (NotAllowedError), quindi si offre un
 * secondo pulsante "Condividi" nel messaggio, che parte da un tocco nuovo.
 * Dove la condivisione di file non c'e' il PDF si scarica e si apre WhatsApp
 * Web col testo, da allegare a mano.
 */
export async function condividiPdf(bytes: Uint8Array, nomeFile: string, testo: string): Promise<void> {
  const file = new File([new Uint8Array(bytes)], nomeFile, { type: 'application/pdf' })

  if (typeof navigator !== 'undefined' && navigator.canShare?.({ files: [file] })) {
    const condividi = () => navigator.share({ files: [file], title: nomeFile, text: testo })
    try {
      await condividi()
    } catch (e) {
      if (e instanceof DOMException && e.name === 'NotAllowedError') {
        toast.success('PDF pronto', {
          duration: 30000,
          action: { label: 'Condividi', onClick: () => { condividi().catch(() => {}) } },
        })
      }
      // AbortError: pannello chiuso dall'utente, niente da dire
    }
    return
  }

  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = nomeFile
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
  window.open(`https://wa.me/?text=${encodeURIComponent(testo)}`, '_blank', 'noopener')
  toast.info('PDF scaricato: allegalo nella chat di WhatsApp che si è aperta')
}
