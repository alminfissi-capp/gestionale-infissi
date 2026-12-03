import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getSettings, getLogoSignedUrl } from '@/actions/impostazioni'
import { getMyPermissions } from '@/lib/permessi'
import { getAvvisiProduzione } from '@/actions/produzione'
import LayoutShell from '@/components/layout/LayoutShell'

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  const [settings, { isAdmin, permessi }, avvisi] = await Promise.all([
    getSettings(),
    getMyPermissions(),
    getAvvisiProduzione(),
  ])
  // Chi non vede Produzione non vede nemmeno il pallino
  const avvisiProduzione = permessi.produzione === 'nessuno' ? null : avvisi

  const logoUrl = settings?.logo_url
    ? await getLogoSignedUrl(settings.logo_url)
    : null

  return (
    <LayoutShell
      logoUrl={logoUrl}
      denominazione={settings?.denominazione ?? null}
      permessi={permessi}
      isAdmin={isAdmin}
      avvisiProduzione={avvisiProduzione}
    >
      {children}
    </LayoutShell>
  )
}
