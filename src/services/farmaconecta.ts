import axios from 'axios'
import { ReminderRow, PendingReminder } from '../types'

const SB_URL     = process.env.SUPABASE_URL!
const SB_SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY!

const sbHeaders = {
  apikey: SB_SERVICE,
  Authorization: `Bearer ${SB_SERVICE}`,
  'Content-Type': 'application/json',
}

function digitsOnly(s: string): string {
  return s.replace(/\D/g, '')
}

export async function getPendingRemindersByPhone(phone: string): Promise<PendingReminder[]> {
  const { data } = await axios.get<ReminderRow[]>(
    `${SB_URL}/rest/v1/reminder_queue`,
    {
      headers: sbHeaders,
      params: {
        status: 'eq.sent',
        select: 'id,status,customers(name,whatsapp),continuous_medications(medication_name),pharmacies(name)',
      },
      timeout: 8_000,
    }
  )

  const phoneDigits = digitsOnly(phone)
  return (data ?? [])
    .filter(r => r.customers && digitsOnly(r.customers.whatsapp ?? '').endsWith(phoneDigits.slice(-9)))
    .map(r => ({
      id: r.id,
      medicationName: r.continuous_medications?.medication_name ?? 'medicamento',
      customerName:   r.customers?.name ?? '',
      pharmacyName:   r.pharmacies?.name ?? 'Farmácia',
    }))
}

export async function markPurchased(reminderId: string): Promise<void> {
  await axios.post(
    `${SB_URL}/rest/v1/rpc/mark_purchased`,
    { p_reminder: reminderId },
    { headers: sbHeaders, timeout: 8_000 }
  )
}

export async function markNoResponse(reminderId: string): Promise<void> {
  await axios.patch(
    `${SB_URL}/rest/v1/reminder_queue?id=eq.${reminderId}`,
    { status: 'no_response', updated_at: new Date().toISOString() },
    { headers: { ...sbHeaders, Prefer: 'return=minimal' }, timeout: 8_000 }
  )
}