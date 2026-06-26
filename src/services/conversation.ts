// Estado de conversa agora persistido em wa_messages no Supabase.
// Este módulo mantém apenas um cache em memória do nome da farmácia
// para evitar queries repetidas na mesma sessão do processo.

const pharmacyCache = new Map<string, { name: string; expiresAt: number }>()

export function cachePharmacy(pharmacyId: string, name: string) {
  pharmacyCache.set(pharmacyId, { name, expiresAt: Date.now() + 30 * 60_000 })
}

export function getCachedPharmacy(pharmacyId: string): string | undefined {
  const entry = pharmacyCache.get(pharmacyId)
  if (!entry || Date.now() > entry.expiresAt) {
    pharmacyCache.delete(pharmacyId)
    return undefined
  }
  return entry.name
}