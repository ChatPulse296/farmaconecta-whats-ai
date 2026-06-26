export interface WebhookPayload {
  event: string
  data: {
    Info: {
      Chat: string
      Sender: string
      IsFromMe: boolean
      IsGroup: boolean
      ID: string
      Type: string
      PushName: string
      Timestamp: string
    }
    Message: {
      conversation?: string
      extendedTextMessage?: { text: string }
      imageMessage?: { caption?: string }
      audioMessage?: Record<string, unknown>
    }
  }
  instanceId: string
  instanceToken: string
}

export interface ConversationMessage {
  role: 'user' | 'assistant'
  content: string
  timestamp: Date
}

export interface ConversationState {
  phone: string
  messages: ConversationMessage[]
  lastActivity: Date
}

export interface PendingReminder {
  id: string
  medicationName: string
  customerName: string
  pharmacyName: string
}

export interface ReminderRow {
  id: string
  status: string
  customers: { name: string; whatsapp: string } | null
  continuous_medications: { medication_name: string } | null
  pharmacies: { name: string } | null
}