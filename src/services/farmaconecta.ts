import axios from 'axios'
import { CustomerRow, ReminderRow, PendingReminder, ConversationMessage } from '../types'

const SB_URL = process.env.SUPABASE_URL!
const SB_SRK = process.env.SUPABASE_SERVICE_ROLE_KEY!
const sbh = {
  apikey: SB_SRK,
  Authorization: `Bearer ${SB_SRK}`,
  'Content-Type': 'application/json',
}

function digits(s: string) { return s.replace(/\D/g, '') }

// -- Customer ----------------------------------------------------------

export async function getCustomerByPhone(phone: string): Promise<CustomerRow | null> {
  const suffix = digits(phone).slice(-9)
  const { data } = await axios.get<CustomerRow[]>(`${SB_URL}/rest/v1/customers`, {
    headers: sbh,
    params: { active: 'eq.true', select: 'id,pharmacy_id,name,whatsapp,lgpd_consent' },
    timeout: 8_000,
  })
  return (data ?? []).find(c => digits(c.whatsapp ?? '').endsWith(suffix)) ?? null
}

export async function revokeConsent(customerId: string): Promise<void> {
  await axios.patch(
    `${SB_URL}/rest/v1/customers?id=eq.${customerId}`,
    { lgpd_consent: false, updated_at: new Date().toISOString() },
    { headers: { ...sbh, Prefer: 'return=minimal' }, timeout: 8_000 }
  )
}

// -- CRM: wa_conversations ---------------------------------------------

export async function upsertConversation(
  pharmacyId: string,
  phone: string,
  status: 'open' | 'pending' | 'resolved',
): Promise<void> {
  await axios.post(
    `${SB_URL}/rest/v1/wa_conversations`,
    { pharmacy_id: pharmacyId, phone, status, updated_at: new Date().toISOString() },
    {
      headers: {
        ...sbh,
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      timeout: 8_000,
    }
  )
}

// -- Reminders ---------------------------------------------------------

export async function getPendingReminders(customerId: string): Promise<PendingReminder[]> {
  const { data } = await axios.get<ReminderRow[]>(`${SB_URL}/rest/v1/reminder_queue`, {
    headers: sbh,
    params: {
      customer_id: `eq.${customerId}`,
      status: 'eq.sent',
      select: 'id,status,continuous_medications(medication_name),pharmacies(name)',
    },
    timeout: 8_000,
  })
  return (data ?? []).map(r => ({
    id: r.id,
    medicationName: r.continuous_medications?.medication_name ?? 'medicamento',
    customerName: '',
    pharmacyName: r.pharmacies?.name ?? 'Farmacia',
  }))
}

export async function setRespondedYes(reminderId: string): Promise<void> {
  await axios.patch(
    `${SB_URL}/rest/v1/reminder_queue?id=eq.${reminderId}`,
    { status: 'responded_yes', responded_at: new Date().toISOString(), updated_at: new Date().toISOString() },
    { headers: { ...sbh, Prefer: 'return=minimal' }, timeout: 8_000 }
  )
}

export async function setRespondedNo(reminderId: string): Promise<void> {
  await axios.patch(
    `${SB_URL}/rest/v1/reminder_queue?id=eq.${reminderId}`,
    { status: 'responded_no', responded_at: new Date().toISOString(), updated_at: new Date().toISOString() },
    { headers: { ...sbh, Prefer: 'return=minimal' }, timeout: 8_000 }
  )
}

export async function markPurchased(reminderId: string): Promise<void> {
  await axios.post(
    `${SB_URL}/rest/v1/rpc/mark_purchased`,
    { p_reminder: reminderId },
    { headers: sbh, timeout: 8_000 }
  )
}

// -- Conversation history (wa_messages) --------------------------------

export async function getHistory(pharmacyId: string, phone: string, limit = 10): Promise<ConversationMessage[]> {
  const { data } = await axios.get<Array<{ role: string; content: string; created_at: string }>>(
    `${SB_URL}/rest/v1/wa_messages`,
    {
      headers: sbh,
      params: {
        pharmacy_id: `eq.${pharmacyId}`,
        phone: `eq.${phone}`,
        order: 'created_at.desc',
        limit,
        select: 'role,content,created_at',
      },
      timeout: 8_000,
    }
  )
  return (data ?? []).reverse().map(m => ({
    role: m.role as 'user' | 'assistant',
    content: m.content,
    timestamp: new Date(m.created_at),
  }))
}

export async function saveMessage(pharmacyId: string, phone: string, role: 'user' | 'assistant', content: string): Promise<void> {
  await axios.post(
    `${SB_URL}/rest/v1/wa_messages`,
    { pharmacy_id: pharmacyId, phone, role, content },
    { headers: { ...sbh, Prefer: 'return=minimal' }, timeout: 8_000 }
  )
}