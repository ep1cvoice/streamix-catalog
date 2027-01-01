import type { ContentItem } from '../types/content'
import { apiRequest } from './client'

export const LANGUAGES = ['Auto', 'English', 'Russian', 'Polish'] as const
export type Language = (typeof LANGUAGES)[number]
export type ChatPick = ContentItem & { reason: string }

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
  items: ChatPick[]
}

// The API accepts at most 10 messages of 2000 characters
const MAX_MESSAGES = 10
export const MAX_LENGTH = 2000

export const sendChat = (messages: ChatMessage[], language: Language) =>
  apiRequest<{ text: string; items: ChatPick[] }>('/chat', {
    method: 'POST',
    body: {
      messages: messages.slice(-MAX_MESSAGES).map(m => ({ ...m, content: m.content.slice(0, MAX_LENGTH) })),
      language,
    },
  })

export const wakeChat = () => apiRequest<void>('/chat/wake', { method: 'POST' })
