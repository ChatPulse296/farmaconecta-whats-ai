import { Router, Request, Response } from 'express'
import { WebhookPayload } from '../types'
import { sendText } from '../services/evolution'
import { runAI } from '../services/ai'
import { getPendingRemindersByPhone, markPurchased, markNoResponse } from '../services/farmaconecta'
import { conversations } from '../services/conversation'

const router = Router()

router.post('/', (req: Request, res: Response) => {
  // Responde imediatamente para não fazer o Evolution Go retentar
  res.status(200).json({ ok: true })
  void processWebhook(req.body as WebhookPayload)
})

async function processWebhook(payload: WebhookPayload) {
  try {
    // Filtra: só mensagens recebidas, não grupos, não do próprio bot
    if (!['Message', 'messages.upsert'].includes(payload.event)) return
    if (!payload.data?.Info) return
    if (payload.data.Info.IsFromMe) return
    if (payload.data.Info.IsGroup) return

    const phone = payload.data.Info.Chat
    const text = (
      payload.data.Message?.conversation ??
      payload.data.Message?.extendedTextMessage?.text ??
      payload.data.Message?.imageMessage?.caption ??
      ''
    ).trim()

    if (!text) return

    console.log(`[webhook] ${phone} → "${text}"`)

    const reminders = await getPendingRemindersByPhone(phone)
    const history   = conversations.get(phone).messages
    const pharmacy  = reminders[0]?.pharmacyName ?? (process.env.PHARMACY_FALLBACK_NAME ?? 'Farmácia')

    conversations.add(phone, 'user', text)

    const result = await runAI(text, history, pharmacy, reminders)

    conversations.add(phone, 'assistant', result.message)

    if (result.action === 'purchased' && result.reminderId) {
      await markPurchased(result.reminderId)
      console.log(`[action] purchased reminder ${result.reminderId}`)
    } else if (result.action === 'declined' && result.reminderId) {
      await markNoResponse(result.reminderId)
      console.log(`[action] declined reminder ${result.reminderId}`)
    }

    await sendText(phone, result.message)
    console.log(`[webhook] bot → "${result.message.slice(0, 60)}..."`)
  } catch (err) {
    console.error('[webhook] error:', err)
  }
}

export default router