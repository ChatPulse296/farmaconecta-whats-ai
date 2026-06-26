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
} from '../services/farmaconecta'

const router = Router()

const HUMAN_HANDOFF_MSG = process.env.HUMAN_HANDOFF_MSG ??
  '🙋 Vou chamar um atendente para te ajudar agora. Um momento!'

const OPTOUT_MSG = process.env.OPTOUT_MSG ??
  'Tudo bem! Você não receberá mais mensagens nossas. Se mudar de ideia, é só nos avisar na farmácia. Até logo! 👋'

router.post('/', (req: Request, res: Response) => {
  res.status(200).json({ ok: true })       // responde antes de processar (anti-timeout)
  void handle(req.body as WebhookPayload)
})

async function handle(payload: WebhookPayload) {
  try {
    // ── Filtra eventos desnecessários ─────────────────────────────────────
    if (!['Message', 'messages.upsert'].includes(payload.event)) return
    if (!payload.data?.Info) return
    if (payload.data.Info.IsFromMe)  return   // mensagem enviada pelo bot
    if (payload.data.Info.IsGroup)   return   // grupos ignorados

    const phone = payload.data.Info.Chat
    const text  = (
      payload.data.Message?.conversation ??
      payload.data.Message?.extendedTextMessage?.text ??
      payload.data.Message?.imageMessage?.caption ??
      ''
    ).trim()

    if (!text) return

    console.log(`[in] ${phone} → "${text.slice(0, 80)}"`)

    // ── Busca cliente no FarmaConecta ──────────────────────────────────────
    const customer = await getCustomerByPhone(phone)

    // ── Opt-out ("SAIR") — processa mesmo sem cliente cadastrado se existir ─
    if (detectOptout(text)) {
      if (customer) await revokeConsent(customer.id)
      await sendText(phone, OPTOUT_MSG)
      console.log(`[optout] ${phone}`)
      return
    }

    // ── LGPD: só responde a clientes com consentimento ────────────────────
    if (!customer || !customer.lgpd_consent) {
      console.log(`[skip] ${phone} — sem cliente ou sem LGPD consent`)
      return
    }

    // ── Busca lembretes pendentes e histórico ─────────────────────────────
    const [reminders, history] = await Promise.all([
      getPendingReminders(customer.id),
      getHistory(customer.pharmacy_id, phone),
    ])

    const pharmacyName = reminders[0]?.pharmacyName ?? process.env.PHARMACY_FALLBACK_NAME ?? 'Farmácia'

    // ── IA ────────────────────────────────────────────────────────────────
    const result = await runAI(text, history, pharmacyName, customer.name, reminders)

    // ── Persiste histórico ────────────────────────────────────────────────
    await Promise.all([
      saveMessage(customer.pharmacy_id, phone, 'user', text),
      saveMessage(customer.pharmacy_id, phone, 'assistant', result.message),
    ])

    // ── Executa ação ──────────────────────────────────────────────────────
    if (result.action === 'purchased' && result.reminderId) {
      // responded_yes primeiro (estado intermediário), depois fecha o ciclo
      await setRespondedYes(result.reminderId)
      await markPurchased(result.reminderId)
      console.log(`[purchased] reminder ${result.reminderId}`)
    } else if (result.action === 'declined' && result.reminderId) {
      await setRespondedNo(result.reminderId)
      console.log(`[declined] reminder ${result.reminderId}`)
    } else if (result.action === 'human') {
      console.log(`[handoff] ${phone} solicitou atendente`)
    }

    // ── Envia resposta ────────────────────────────────────────────────────
    const reply = result.action === 'human'
      ? `${result.message}\n\n${HUMAN_HANDOFF_MSG}`
      : result.message

    await sendText(phone, reply)
    console.log(`[out] → "${reply.slice(0, 80)}"`)
  } catch (err) {
    console.error('[webhook] error:', err)
  }
}

export default router