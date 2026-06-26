import { Router, Request, Response } from 'express'
import { WebhookPayload } from '../types'
import { sendText } from '../services/evolution'
import { runAI, detectOptout } from '../services/ai'
import {
  getCustomerByPhone,
  getPendingReminders,
  setRespondedYes,
  setRespondedNo,
  markPurchased,
  revokeConsent,
  getHistory,
  saveMessage,
  upsertConversation,
} from '../services/farmaconecta'

const router = Router()

const HUMAN_HANDOFF_MSG = process.env.HUMAN_HANDOFF_MSG ??
  '🙋 Vou chamar um atendente para te ajudar agora. Um momento!'

const OPTOUT_MSG = process.env.OPTOUT_MSG ??
  'Tudo bem! Voce nao recebera mais mensagens nossas. Se mudar de ideia, e so nos avisar na farmacia. Ate logo! 👋'

router.post('/', (req: Request, res: Response) => {
  res.status(200).json({ ok: true })
  void handle(req.body as WebhookPayload)
})

async function handle(payload: WebhookPayload) {
  try {
    if (!['Message', 'messages.upsert'].includes(payload.event)) return
    if (!payload.data?.Info) return
    if (payload.data.Info.IsFromMe)  return
    if (payload.data.Info.IsGroup)   return

    const phone = payload.data.Info.Chat
    const text  = (
      payload.data.Message?.conversation ??
      payload.data.Message?.extendedTextMessage?.text ??
      payload.data.Message?.imageMessage?.caption ??
      ''
    ).trim()

    if (!text) return

    console.log(`[in] ${phone} — "${text.slice(0, 80)}"`)

    const customer = await getCustomerByPhone(phone)

    if (detectOptout(text)) {
      if (customer) await revokeConsent(customer.id)
      await sendText(phone, OPTOUT_MSG)
      console.log(`[optout] ${phone}`)
      return
    }

    if (!customer || !customer.lgpd_consent) {
      console.log(`[skip] ${phone} — sem cliente ou sem LGPD consent`)
      return
    }

    // ── Cria ou reabre conversa no CRM ─────────────────────────────────────
    await upsertConversation(customer.pharmacy_id, phone, 'open')

    const [reminders, history] = await Promise.all([
      getPendingReminders(customer.id),
      getHistory(customer.pharmacy_id, phone),
    ])

    const pharmacyName = reminders[0]?.pharmacyName ?? process.env.PHARMACY_FALLBACK_NAME ?? 'Farmacia'

    const result = await runAI(text, history, pharmacyName, customer.name, reminders)

    await Promise.all([
      saveMessage(customer.pharmacy_id, phone, 'user', text),
      saveMessage(customer.pharmacy_id, phone, 'assistant', result.message),
    ])

    // ── Determina status CRM baseado na acao ──────────────────────────────
    let crmStatus: 'open' | 'pending' | 'resolved'
    if (result.action === 'purchased') {
      crmStatus = 'resolved'
    } else if (result.action === 'declined') {
      crmStatus = 'pending'    // farmaceutico revisa recusa
    } else if (result.action === 'human') {
      crmStatus = 'pending'    // handoff para humano
    } else {
      crmStatus = 'pending'    // Yava respondeu, aguardando cliente
    }

    if (result.action === 'purchased' && result.reminderId) {
      await setRespondedYes(result.reminderId)
      await markPurchased(result.reminderId)
      console.log(`[purchased] reminder ${result.reminderId}`)
    } else if (result.action === 'declined' && result.reminderId) {
      await setRespondedNo(result.reminderId)
      console.log(`[declined] reminder ${result.reminderId}`)
    } else if (result.action === 'human') {
      console.log(`[handoff] ${phone} solicitou atendente`)
    }

    const reply = result.action === 'human'
      ? `${result.message}\n\n${HUMAN_HANDOFF_MSG}`
      : result.message

    await sendText(phone, reply)
    await upsertConversation(customer.pharmacy_id, phone, crmStatus)
    console.log(`[out] ${phone} — crm:${crmStatus} — "${reply.slice(0, 80)}"`)
  } catch (err) {
    console.error('[webhook] error:', err)
  }
}

export default router