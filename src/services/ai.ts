import OpenAI from 'openai'
import { ConversationMessage, PendingReminder } from '../types'

const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY! })

function systemPrompt(pharmacyName: string, reminders: PendingReminder[]): string {
  const reminderBlock = reminders.length > 0
    ? `Lembretes pendentes deste cliente:\n${reminders.map(r => `- ${r.medicationName} (id: ${r.id})`).join('\n')}`
    : 'Este cliente não tem lembretes pendentes.'

  return `Você é o assistente de WhatsApp da ${pharmacyName}. Seu nome é Pharma.
Seu objetivo principal: confirmar ou cancelar recompras de medicamentos contínuos.

${reminderBlock}

REGRAS:
1. Seja curto, amigável e informal (tom de WhatsApp, max 2-3 frases).
2. Se o cliente confirmar ("SIM", "quero", "pode separar", "tá bom", "sim por favor" etc):
   - Confirme que vai separar e diga quando pode buscar.
   - Retorne o marcador: ACTION:purchased:REMINDER_ID
3. Se o cliente recusar ("NÃO", "não preciso", "depois", "cancelar" etc):
   - Agradeça e diga pra avisar quando quiser.
   - Retorne o marcador: ACTION:declined:REMINDER_ID
4. Se for outra mensagem, responda brevemente e retorne: ACTION:none
5. O marcador ACTION fica na última linha da resposta, sem texto após ele.
6. Substitua REMINDER_ID pelo id real do lembrete (se houver apenas 1, use-o; se houver vários, use o mais relevante pela conversa).

Exemplo de resposta positiva:
"Perfeito! Já separei sua Losartana aqui na ${pharmacyName}. Pode passar quando quiser buscar! 💊
ACTION:purchased:abc-123"`
}

export interface AIResult {
  message: string
  action: 'purchased' | 'declined' | 'none'
  reminderId?: string
}

export async function runAI(
  userText: string,
  history: ConversationMessage[],
  pharmacyName: string,
  reminders: PendingReminder[]
): Promise<AIResult> {
  const messages: OpenAI.ChatCompletionMessageParam[] = [
    { role: 'system', content: systemPrompt(pharmacyName, reminders) },
    ...history.slice(-8).map(m => ({ role: m.role, content: m.content }) as OpenAI.ChatCompletionMessageParam),
    { role: 'user', content: userText },
  ]

  const resp = await client.chat.completions.create({
    model: process.env.OPENAI_MODEL ?? 'gpt-4o-mini',
    messages,
    max_tokens: 220,
    temperature: 0.3,
  })

  const fullText = (resp.choices[0].message.content ?? '').trim()
  const lines = fullText.split('\n')
  const lastLine = lines[lines.length - 1].trim()
  const message = lines.slice(0, -1).join('\n').trim() || fullText

  let action: AIResult['action'] = 'none'
  let reminderId: string | undefined

  const match = lastLine.match(/^ACTION:(purchased|declined|none)(?::(.+))?$/)
  if (match) {
    action = match[1] as AIResult['action']
    reminderId = match[2]
  }

  return { message: action === 'none' && !match ? fullText : message, action, reminderId }
}