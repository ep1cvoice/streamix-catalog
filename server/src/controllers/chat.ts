import { Router } from 'express'
import { z } from 'zod'
import ChatUsage from '../models/chatUsage.js'
import ListItem, { toClientItem } from '../models/listItem.js'
import { requireAuth, authedUserId } from '../middleware/requireAuth.js'
import { AI_SECRET, AI_URL } from '../utils/config.js'
import * as logger from '../utils/logger.js'
import { itemSchema } from './lists.js'

const DAILY_LIMIT = 20
const MAX_FAVORITES = 30
const AI_TIMEOUT_MS = 90_000

const cardSchema = itemSchema.extend({ duration: z.number().int().positive().optional() })

const chatSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().trim().min(1, 'message is empty').max(2000, 'message is too long'),
        items: z.array(cardSchema).max(3).default([]),
      }),
    )
    .min(1)
    .max(10)
    .refine(messages => messages.at(-1)?.role === 'user', 'the last message must be from the user'),
  language: z.enum(['Auto', 'English', 'Russian', 'Polish']).default('Auto'),
})

const replySchema = z.object({
  text: z.string(),
  items: z.array(cardSchema.extend({ reason: z.string() })),
})

async function askAgent(body: object, secret: string): Promise<z.infer<typeof replySchema> | null> {
  try {
    const response = await fetch(`${AI_URL}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-AI-Secret': secret },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(AI_TIMEOUT_MS),
    })
    if (!response.ok) throw new Error(`status ${response.status}`)
    return replySchema.parse(await response.json())
  } catch (error) {
    logger.error('AI service failed:', error)
    return null
  }
}

const chatRouter = Router()

chatRouter.post('/wake', requireAuth, (_req, res) => {
  fetch(`${AI_URL}/health`, { signal: AbortSignal.timeout(AI_TIMEOUT_MS) }).catch((error: unknown) =>
    logger.error('AI service did not wake up:', error),
  )
  res.status(204).end()
})

chatRouter.post('/', requireAuth, async (req, res) => {
  const { messages, language } = chatSchema.parse(req.body)
  if (!AI_SECRET) {
    logger.error('AI_SECRET is not set, chat is disabled')
    res.status(503).json({ error: 'chat is unavailable' })
    return
  }

  const user = authedUserId(req)
  const today = { user, day: new Date().toISOString().slice(0, 10) }
  const usage = await ChatUsage.findOneAndUpdate(
    today,
    { $inc: { count: 1 } },
    { upsert: true, returnDocument: 'after' },
  )
  if (usage.count > DAILY_LIMIT) {
    res.status(429).json({ error: `daily limit of ${DAILY_LIMIT} messages reached, come back tomorrow` })
    return
  }

  const favorites = await ListItem.find({ user, list: 'favorites' }).sort({ addedAt: -1 }).limit(MAX_FAVORITES)
  const reply = await askAgent({ messages, language, favorites: favorites.map(toClientItem) }, AI_SECRET)
  if (!reply) {
    await ChatUsage.updateOne(today, { $inc: { count: -1 } })
    res.status(502).json({ error: 'the assistant is unavailable, try again' })
    return
  }
  res.json(reply)
})

export default chatRouter
