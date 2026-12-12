'use client'

import Link from 'next/link'
import Image from 'next/image'
import { usePathname, useRouter } from 'next/navigation'
import {
  LayoutDashboard,
  CalendarDays,
  PlusCircle,
  ClipboardList,
  Users,
  BookOpen,
  Database,
  Settings,
  LogOut,
  ChevronLeft,
  ChevronRight,
  X,
  FolderOpen,
  Ruler,
  Library,
  Warehouse,
  UserCog,
  Briefcase,
  IdCard,
  Factory,
  Sparkles,
  Receipt,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import type { ModuloApp, PermessiUtente } from '@/types/permessi'

type NavItem = {
  href: string
  label: string
  icon: React.ElementType
  modulo: ModuloApp | null
  requiresWrite?: boolean
  adminOnly?: boolean
}

const NAV_ITEMS: NavItem[] = [
  { href: '/',                    label: 'Dashboard',           icon: LayoutDashboard, modulo: 'dashboard' },
  { href: '/calendario',          label: 'Calendario',          icon: CalendarDays,    modulo: 'calendario' },
  { href: '/preventivi/nuovo',    label: 'Nuovo Preventivo',    icon: PlusCircle,      modulo: 'preventivi', requiresWrite: true },
  { href: '/preventivi',          label: 'Preventivi Salvati',  icon: ClipboardList,   modulo: 'preventivi' },
  { href: '/clienti',             label: 'Gestione Clienti',    icon: Users,           modulo: 'clienti' },
  { href: '/listini',             label: 'Gestione Listini',    icon: BookOpen,        modulo: 'listini' },
  { href: '/cataloghi',           label: 'Cataloghi e Brochure',icon: FolderOpen,      modulo: 'cataloghi' },
  { href: '/rilievo',             label: 'Rilievi e progettazione', icon: Ruler,           modulo: 'rilievo' },
  { href: '/catalogo-fp',         label: 'Catalogo FP PRO',     icon: Library,         modulo: 'rilievo' },
  { href: '/magazzino',           label: 'Magazzino',           icon: Warehouse,       modulo: 'magazzino' },
  { href: '/commesse',            label: 'Commesse / Scadenze', icon: Briefcase,       modulo: 'commesse' },
  { href: '/dipendenti',          label: 'Dipendenti',          icon: IdCard,          modulo: 'dipendenti' },
  { href: '/produzione',          label: 'Produzione',          icon: Factory,         modulo: 'produzione' },
  { href: '/fatture-fornitori',   label: 'Fatture',             icon: Receipt,         modulo: 'fatture_fornitori' },
  { href: '/import-export',       label: 'Import / Export',     icon: Database,        modulo: 'impostazioni' },
  { href: '/impostazioni',        label: 'Impostazioni',        icon: Settings,        modulo: 'impostazioni' },
  { href: '/impostazioni/utenti', label: 'Gestione Utenti',     icon: UserCog,         modulo: 'impostazioni', adminOnly: true },
]

/** Pallini accanto a "Produzione": rosso arrivi in ritardo, arancione conferme da firmare. */
export type AvvisiProduzione = { ritardi: number; daFirmare: number }

interface Props {
  logoUrl: string | null
  denominazione: string | null
  permessi: PermessiUtente
  isAdmin: boolean
  avvisiProduzione: AvvisiProduzione | null
  collapsed: boolean
  onToggleCollapse: () => void
  mobileOpen: boolean
  onMobileClose: () => void
  aiOpen: boolean
  onAiToggle: () => void
}

export default function Sidebar({
  logoUrl,
  denominazione,
  permessi,
  isAdmin,
  avvisiProduzione,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onMobileClose,
  aiOpen,
  onAiToggle,
}: Props) {
  const pathname = usePathname()
  const router = useRouter()

  const handleLogout = async () => {
    const supabase = createClient()
    await supabase.auth.signOut()
    router.push('/login')
  }

  const initial = (denominazione || 'A').charAt(0).toUpperCase()

  const visibleItems = NAV_ITEMS.filter((item) => {
    if (item.adminOnly) return isAdmin
    if (item.modulo === null) return true
    const accesso = permessi[item.modulo]
    if (accesso === 'nessuno') return false
    if (item.requiresWrite) return accesso === 'scrittura'
    return true
  })

  return (
    <aside
      className={cn(
        'fixed inset-y-0 left-0 z-30 flex flex-col bg-white dark:bg-gray-900 border-r border-gray-200 dark:border-gray-800',
        'transition-all duration-300 ease-in-out',
        mobileOpen ? 'translate-x-0' : '-translate-x-full',
        'lg:relative lg:translate-x-0 lg:z-auto lg:shrink-0 lg:h-screen',
        'w-64',
        collapsed && 'lg:w-16',
      )}
    >
      {/* Header */}
      <div
        className={cn(
          'relative flex items-start gap-2 border-b border-gray-200 dark:border-gray-800 shrink-0 p-4',
          collapsed && 'lg:flex-col lg:items-center lg:gap-2 lg:p-3',
        )}
      >
        <button
          className="lg:hidden absolute top-3 right-3 p-1.5 rounded-md text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 active:bg-gray-200 dark:active:bg-gray-700"
          onClick={onMobileClose}
          aria-label="Chiudi menu"
        >
          <X className="h-4 w-4" />
        </button>

        <div
          className={cn(
            'hidden h-8 w-8 rounded-md bg-blue-600 items-center justify-center shrink-0',
            collapsed && 'lg:flex',
          )}
        >
          <span className="text-white text-xs font-bold">{initial}</span>
        </div>

        <div className={cn('flex flex-col flex-1 min-w-0', collapsed && 'lg:hidden')}>
          {logoUrl ? (
            <div className="relative h-10 w-full mb-2">
              <Image src={logoUrl} alt="Logo" fill className="object-contain object-left" />
            </div>
          ) : null}
          <p className="text-sm font-bold text-gray-900 dark:text-gray-100 truncate">
            {denominazione || 'A.L.M. Infissi'}
          </p>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">Gestionale</p>
        </div>

        {/* Controlli desktop: Esci (in alto) + Comprimi (sotto) */}
        <div
          className={cn(
            'hidden lg:flex flex-col items-end gap-1 shrink-0',
            collapsed && 'lg:items-center',
          )}
        >
          <Button
            variant="ghost"
            size="sm"
            title={collapsed ? 'Esci' : undefined}
            className={cn(
              'h-8 gap-2 px-2 text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100',
              collapsed && 'w-8 px-0 justify-center',
            )}
            onClick={handleLogout}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span className={cn('text-sm', collapsed && 'lg:hidden')}>Esci</span>
          </Button>

          <Button
            variant="ghost"
            size="sm"
            title={collapsed ? 'Espandi menu' : 'Comprimi menu'}
            aria-label={collapsed ? 'Espandi menu' : 'Comprimi menu'}
            className="h-8 w-8 px-0 justify-center text-gray-400 dark:text-gray-600 hover:text-gray-600 dark:hover:text-gray-300"
            onClick={onToggleCollapse}
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4 shrink-0" />
            ) : (
              <ChevronLeft className="h-4 w-4 shrink-0" />
            )}
          </Button>
        </div>
      </div>

      {/* Navigazione */}
      <nav className="flex-1 overflow-y-auto p-2 space-y-0.5">
        {visibleItems.map(({ href, label, icon: Icon }) => {
          const isActive =
            href === '/' || href === '/preventivi'
              ? pathname === href
              : pathname.startsWith(href)

          return (
            <Link
              key={href}
              href={href}
              title={collapsed ? label : undefined}
              className={cn(
                'flex items-center gap-3 rounded-md text-sm font-medium transition-colors py-2.5 px-3',
                collapsed && 'lg:justify-center lg:px-0',
                isActive
                  ? 'bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-400'
                  : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-gray-100 active:bg-gray-200 dark:active:bg-gray-700',
              )}
            >
              <span className="relative shrink-0">
                <Icon className="h-4 w-4" />
                {/* Menu stretto: solo un puntino sull'icona, del colore più urgente */}
                {href === '/produzione' && collapsed && avvisiProduzione &&
                  (avvisiProduzione.ritardi > 0 || avvisiProduzione.daFirmare > 0) && (
                  <span className={cn(
                    'absolute -right-1 -top-1 hidden h-2 w-2 rounded-full lg:block',
                    avvisiProduzione.ritardi > 0 ? 'bg-red-500' : 'bg-orange-500',
                  )} />
                )}
              </span>
              <span className={cn('truncate', collapsed && 'lg:hidden')}>{label}</span>
              {href === '/produzione' && avvisiProduzione && (
                <span className={cn('ml-auto flex items-center gap-1', collapsed && 'lg:hidden')}>
                  {avvisiProduzione.ritardi > 0 && (
                    <span
                      title={`${avvisiProduzione.ritardi} arrivi in ritardo`}
                      className="min-w-5 rounded-full bg-red-500 px-1.5 text-center text-[11px] font-semibold leading-5 text-white"
                    >
                      {avvisiProduzione.ritardi}
                    </span>
                  )}
                  {avvisiProduzione.daFirmare > 0 && (
                    <span
                      title={`${avvisiProduzione.daFirmare} conferme d’ordine da firmare`}
                      className="min-w-5 rounded-full bg-orange-500 px-1.5 text-center text-[11px] font-semibold leading-5 text-white"
                    >
                      {avvisiProduzione.daFirmare}
                    </span>
                  )}
                </span>
              )}
            </Link>
          )
        })}
      </nav>

      {/* Footer */}
      <div className="p-2 border-t border-gray-200 dark:border-gray-800 space-y-0.5 shrink-0">
        <Button
          variant="ghost"
          size="sm"
          title={collapsed ? 'Assistente AI' : undefined}
          className={cn(
            'w-full gap-3 justify-start px-3',
            collapsed && 'lg:justify-center lg:px-0',
            aiOpen
              ? 'bg-teal-50 text-teal-700 hover:bg-teal-100 dark:bg-teal-950 dark:text-teal-400'
              : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100',
          )}
          onClick={onAiToggle}
        >
          <Sparkles className="h-4 w-4 shrink-0" />
          <span className={cn(collapsed && 'lg:hidden')}>Assistente AI</span>
        </Button>

        {/* Esci — solo mobile (su desktop è nell'header) */}
        <Button
          variant="ghost"
          size="sm"
          className="lg:hidden w-full gap-3 text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 justify-start px-3"
          onClick={handleLogout}
        >
          <LogOut className="h-4 w-4 shrink-0" />
          <span>Esci</span>
        </Button>

        {/* Powered by Win Systems */}
        <div className={cn('pt-2 mt-1', collapsed && 'lg:hidden')}>
          <div className="flex flex-col items-center rounded-md border border-gray-200 dark:border-gray-700 bg-white px-3 py-1.5">
            <span className="mb-0.5 text-[9px] font-medium uppercase tracking-wider text-gray-400">
              Powered by
            </span>
            <Image
              src="/win-systems-logo.png"
              alt="Win Systems"
              width={160}
              height={84}
              className="h-auto w-full max-w-[130px] object-contain"
            />
          </div>
        </div>
      </div>
    </aside>
  )
}
