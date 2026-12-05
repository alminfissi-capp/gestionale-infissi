'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getOrgId } from '@/lib/auth'
import { requireAccesso } from '@/lib/permessi'
import {
  caricaContestoPromemoria, inviaPromemoria, type ContestoPromemoria,
} from '@/lib/promemoria-anticipi-db'

/** Tutto quello che serve alla finestra promemoria dell'anticipo. */
export async function getPromemoriaAnticipo(anticipoId: string): Promise<ContestoPromemoria | null> {
  await requireAccesso('commesse', 'lettura')
  const supabase = await createClient()
  const orgId = await getOrgId()
  return caricaContestoPromemoria(supabase, orgId, anticipoId)
}

/**
 * Salva interruttore, nome ed email. Accendendo l'interruttore l'email diventa
 * obbligatoria: il giro automatico usa solo quella salvata, mai una indovinata.
 */
export async function salvaPromemoriaAnticipo(
  anticipoId: string, input: { attivi: boolean; email: string; nome: string },
): Promise<void> {
  await requireAccesso('commesse', 'scrittura')
  const email = input.email.trim()
  if (input.attivi && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Per i promemoria automatici serve l’email del cliente')
  }
  const supabase = await createClient()
  const orgId = await getOrgId()
  const { error } = await supabase
    .from('anticipi_fattura')
    .update({
      promemoria_attivi: input.attivi,
      promemoria_email: email || null,
      promemoria_nome: input.nome.trim() || null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', anticipoId)
    .eq('organization_id', orgId)
  if (error) throw new Error(error.message)
  revalidatePath('/commesse', 'layout')
}

/** Invio a mano, a qualunque distanza dalla scadenza (anche dopo: diventa un sollecito). */
export async function inviaPromemoriaManuale(anticipoId: string, email: string, nome: string): Promise<void> {
  await requireAccesso('commesse', 'scrittura')
  const supabase = await createClient()
  const orgId = await getOrgId()
  const contesto = await caricaContestoPromemoria(supabase, orgId, anticipoId)
  if (!contesto) throw new Error('Anticipo non trovato')
  await inviaPromemoria(supabase, orgId, contesto, 'manuale', email, nome)
  revalidatePath('/commesse', 'layout')
}
