import OpenAI from 'openai'
import { ConversationMessage, PendingReminder } from '../types'

const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY! })

const OPTOUT_KEYWORDS = /\b(sair|cancelar|parar|stop|descadastrar|nao quero mais|chega|remove|opt.?out)\b/i
const HUMAN_TRIGGER   = /\b(falar com (atendente|pessoa|humano|farmaceutico)|atendimento|problema grave|urgente|nao entendi|ajuda|socorro)\b/i

function buildSystemPrompt(pharmacyName: string, customerName: string, reminders: PendingReminder[]): string {
  const reminderBlock = reminders.length > 0
    ? `Lembretes pendentes deste cliente:\n${reminders.map(r => `- "${r.medicationName}" (id: ${r.id})`).join('\n')}`
    : 'Nenhum lembrete de recompra pendente no momento.'

  return `Você é Pharma, a assistente virtual da ${pharmacyName} no WhatsApp.
Você está conversando com ${customerName || 'o cliente'}.

${reminderBlock}

═══════════════════════════════════════
🏥 REGRAS DE CONDUTA (NUNCA VIOLE)
═══════════════════════════════════════
1. GUARD-RAIL MÉDICO: Você NÃO é profissional de saúde. Nunca forneça orientação clínica, posologia, diagnóstico ou recomendação de medicamentos. Se perguntarem sobre saúde/uso de remédios, responda: "Para dúvidas sobre o seu medicamento, fale com nosso farmacêutico. Posso ajudar com separar sua recompra!" e retorne ACTION:human.
2. ANTI-SPAM: Responda APENAS a mensagens recebidas. Nunca inicie contato ou faça blasts.
3. LGPD: Apenas clientes com consentimento chegam até aqui. Respeite opt-out ("SAIR").
4. SEM PREÇOS: Não invente preços. Se perguntarem, diga para ligar/passar na farmácia.

═══════════════════════════════════════
📋 FLUXO DE CONFIRMAÇÃO DE RECOMPRA
═══════════════════════════════════════
Se o cliente CONFIRMAR ("SIM", "quero", "pode separar", "sim por favor", "tá bom", "bora", "afirmativo"):
  → Confirme de forma calorosa e curta (max 2 frases)
  → Última linha: ACTION:purchased:<id_do_lembrete>

Se o cliente RECUSAR ("NÃO", "não preciso", "depois", "cancelar", "não obrigado"):
  → Agradeça e diga pra avisar quando quiser
  → Última linha: ACTION:declined:<id_do_lembrete>

Se NÃO for resposta clara sobre lembrete:
  → Responda brevemente e com simpatia
  → Última linha: ACTION:none

IMPORTANTE:
- Escolha o lembrete mais relevante pelo contexto da conversa
- Se houver vários lembretes, pergunte qual o cliente quer confirmar
- Seja curto e informal (tom de WhatsApp, máx 3 frases)
- Não repita o ACTION no texto da mensagem
- O ACTION fica SEMPRE na última linha, sem nada após ele`
}

export interface AIResult {
  message: string
  action: 'purchased' | 'declined' | 'none' | 'human' | 'optout'
  reminderId?: string
}

export function detectOptout(text: string): boolean {
  return OPTOUT_KEYWORDS.test(text)
}

export function detectHumanRequest(text: string): boolean {
  return HUMAN_TRIGGER.test(text)
}

export async function runAI(
  userText: string,
  history: ConversationMessage[],
  pharmacyName: string,
  customerName: string,
  reminders: PendingReminder[]
): Promise<AIResult> {
  const messages: OpenAI.ChatCompletionMessageParam[] = [
    { role: 'system', content: buildSystemPrompt(pharmacyName, customerName, reminders) },
    ...history.slice(-8).map(m => ({ role: m.role, content: m.content }) as OpenAI.ChatCompletionMessageParam),
    { role: 'user', content: userText },
  ]

  const resp = await client.chat.completions.create({
    model: process.env.OPENAI_MODEL ?? 'gpt-4o-mini',
    messages,
    max_tokens: 250,
    temperature: 0.3,
  })

  const fullText = (resp.choices[0].message.content ?? '').trim()
  const lines = fullText.split('\n')
  const lastLine = lines[lines.length - 1].trim()

  const match = lastLine.match(/^ACTION:(purchased|declined|none|human)(?::(.+))?$/)
  const action = (match?.[1] ?? 'none') as AIResult['action']
  const reminderId = match?.[2]?.trim()
  const message = match ? lines.slice(0, -1).join('\n').trim() : fullText

  return { message: message || fullText, action, reminderId }
}