import type { NextConfig } from 'next'
import { copyFileSync, existsSync } from 'fs'
import { join } from 'path'
import withSerwist from '@serwist/next'
import { randomUUID } from 'crypto'

// Copia il PDF.js worker in public/ ad ogni build/dev start
const workerSrc = join(process.cwd(), 'node_modules', 'pdfjs-dist', 'build', 'pdf.worker.min.mjs')
const workerDst = join(process.cwd(), 'public', 'pdf.worker.min.mjs')
if (existsSync(workerSrc) && !existsSync(workerDst)) {
  copyFileSync(workerSrc, workerDst)
}

const nextConfig: NextConfig = {
  // @react-pdf/renderer usa moduli nativi (fontkit, pdfkit) che webpack non può bundlare
  serverExternalPackages: ['@react-pdf/renderer', 'sharp'],
  // Upload via Server Action: il default 1MB blocca i PDF scansionati (2-3MB).
  // Resta comunque il tetto di Vercel sul corpo della richiesta (~4,5MB), che
  // questo valore non può alzare: i file grandi vanno caricati dal browser
  // direttamente su Supabase Storage (vedi DialogDocumenti/DialogPreventivoManuale).
  experimental: {
    serverActions: { bodySizeLimit: '20mb' },
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'xawyrtqclpeylxnhwhwo.supabase.co',
        pathname: '/storage/v1/object/**',
      },
    ],
  },
}

export default withSerwist({
  swSrc: 'app/sw.ts',
  swDest: 'public/sw.js',
  // La pagina "Nessuna connessione" non e' un file statico: senza questa riga non
  // finiva nella cache e, senza rete, il telefono mostrava il suo errore
  // "impossibile raggiungere il sito". Revisione nuova a ogni build.
  additionalPrecacheEntries: [{ url: '/offline', revision: randomUUID() }],
  disable: process.env.NODE_ENV === 'development',
  // Il worker lo registra solo components/pwa/ServiceWorkerRegistration, che
  // salta le pagine di fornitori e clienti (lib/pagine-esterne.ts). Con la
  // registrazione automatica di Serwist si installava anche su /o/ e /p/.
  register: false,
})(nextConfig)
