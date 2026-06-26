import { ConversationMessage, ConversationState } from '../types'

const TTL_MS = 30 * 60 * 1000

class ConversationManager {
  private store = new Map<string, ConversationState>()

  get(phone: string): ConversationState {
    const s = this.store.get(phone)
    if (s && Date.now() - s.lastActivity.getTime() < TTL_MS) return s
    const fresh: ConversationState = { phone, messages: [], lastActivity: new Date() }
    this.store.set(phone, fresh)
    return fresh
  }

  add(phone: string, role: 'user' | 'assistant', content: string) {
    const s = this.get(phone)
    s.messages.push({ role, content, timestamp: new Date() })
    s.lastActivity = new Date()
    if (s.messages.length > 20) s.messages = s.messages.slice(-20)
  }

  cleanup() {
    const now = Date.now()
    for (const [phone, s] of this.store) {
      if (now - s.lastActivity.getTime() > TTL_MS) this.store.delete(phone)
    }
  }
}

export const conversations = new ConversationManager()