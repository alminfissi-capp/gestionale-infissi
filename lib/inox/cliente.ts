// Nome del cliente di un progetto inox: sempre "Nome Cognome" (o ragione sociale).
import type { ClienteSnapshotRilievo } from '@/types/rilievo-veloce'

export const nomeCliente = (c: ClienteSnapshotRilievo | null | undefined) =>
  !c ? '' : c.tipo === 'azienda' ? c.ragione_sociale ?? '' : [c.nome, c.cognome].filter(Boolean).join(' ')
