// Pulsanti dei documenti per l'officina nella scheda del progetto inox.
import Link from 'next/link'
import { FileDown, Wrench } from 'lucide-react'
import { buttonVariants } from '@/components/ui/button'

export default function DocumentiOfficina({ progettoId }: { progettoId: string }) {
  return (
    <>
      <Link href={`/rilievo-inox/${progettoId}/officina`} className={buttonVariants({ variant: 'outline', className: 'h-11' })}>
        <Wrench className="size-4 mr-1" />Scheda officina
      </Link>
      <a href={`/api/inox/${progettoId}/distinta`} className={buttonVariants({ variant: 'outline', className: 'h-11' })}>
        <FileDown className="size-4 mr-1" />Distinta di taglio
      </a>
    </>
  )
}
