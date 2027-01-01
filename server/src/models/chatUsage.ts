import { Schema, model } from 'mongoose'

const chatUsageSchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  day: { type: String, required: true },
  count: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now, expires: '2d' },
})

chatUsageSchema.index({ user: 1, day: 1 }, { unique: true })

const ChatUsage = model('ChatUsage', chatUsageSchema)

export default ChatUsage
