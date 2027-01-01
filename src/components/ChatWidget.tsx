import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowUp, MessageCircle, X } from 'lucide-react'
import { LANGUAGES, MAX_LENGTH, sendChat, wakeChat, type ChatMessage, type Language } from '../api/chat'
import { useAuthContext } from '../context/AuthContext'
import ChatCard from './ChatCard'

const SUGGESTIONS = ['Something like my favorites', 'A comedy under 2 hours', 'A short series for the weekend']

// The key clears the conversation when the account changes
export default function ChatWidget() {
  const { status, user } = useAuthContext()
  if (status === 'loading') return null
  return <Chat key={user?.id ?? 'guest'} isGuest={!user} />
}

function Chat({ isGuest }: { isGuest: boolean }) {
  const [isOpen, setIsOpen] = useState(false)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [language, setLanguage] = useState<Language>('English')
  const listRef = useRef<HTMLDivElement>(null)
  const { pathname, search } = useLocation()

  const chat = useMutation({
    mutationFn: (history: ChatMessage[]) => sendChat(history, language),
    onSuccess: ({ text, items }) => setMessages(prev => [...prev, { role: 'assistant', content: text, items }]),
    onError: (_error, history) => {
      setMessages(history.slice(0, -1))
      setInput(history[history.length - 1].content)
    },
  })

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
  }, [messages, isOpen, chat.isPending, chat.error])

  function open() {
    setIsOpen(true)
    if (!isGuest) wakeChat().catch((error: unknown) => console.error('Failed to wake the assistant:', error))
  }

  function send(text: string) {
    const content = text.trim()
    if (!content || chat.isPending) return
    const history: ChatMessage[] = [...messages, { role: 'user', content, items: [] }]
    setMessages(history)
    setInput('')
    chat.mutate(history)
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    send(input)
  }

  return (
    <>
      {!isOpen && (
        <button
          onClick={open}
          className='fixed right-4 bottom-4 z-30 h-13 w-13 flex items-center justify-center rounded-full bg-red-600 hover:bg-red-500 text-white shadow-lg transition-colors cursor-pointer'
          aria-label='Open movie assistant'
        >
          <MessageCircle size={24} />
        </button>
      )}

      <AnimatePresence>
        {isOpen && (
          <motion.div
            role='dialog'
            aria-label='Movie assistant'
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.97 }}
            transition={{ duration: 0.2 }}
            className='fixed inset-0 sm:inset-auto sm:right-4 sm:bottom-4 z-50 sm:w-[360px] sm:h-[560px] sm:max-h-[calc(100dvh-2rem)] flex flex-col origin-bottom-right overflow-hidden bg-[#0d0d0d] text-white sm:rounded-xl sm:border border-white/10 shadow-2xl'
          >
            <div className='flex items-center gap-2 px-4 py-3 border-b border-white/10'>
              <h2 className='flex-1 font-semibold text-sm'>Movie assistant</h2>
              {!isGuest && (
                <select
                  value={language}
                  onChange={e => setLanguage(LANGUAGES.find(l => l === e.target.value) ?? 'English')}
                  className='bg-[#1c1c1c] text-xs text-gray-300 rounded px-2 py-1 cursor-pointer'
                  aria-label='Reply language'
                >
                  {LANGUAGES.map(l => <option key={l}>{l}</option>)}
                </select>
              )}
              <button
                onClick={() => setIsOpen(false)}
                className='p-1 text-gray-400 hover:text-white transition-colors cursor-pointer'
                aria-label='Close movie assistant'
              >
                <X size={20} />
              </button>
            </div>

            {isGuest ? (
              <div className='flex-1 flex flex-col items-center justify-center gap-4 p-6 text-center'>
                <p className='text-sm text-gray-400'>Sign in to get movie recommendations based on your favorites.</p>
                <Link
                  to={`/login?redirect=${encodeURIComponent(pathname + search)}`}
                  onClick={() => setIsOpen(false)}
                  className='px-5 py-2 text-sm font-semibold bg-red-600 hover:bg-red-500 rounded transition-colors'
                >
                  Sign in
                </Link>
              </div>
            ) : (
              <>
                <div ref={listRef} aria-live='polite' className='modal-scroll flex-1 overflow-y-auto overscroll-contain p-4 space-y-3'>
                  {messages.length === 0 && (
                    <div className='space-y-2'>
                      <p className='pb-2 text-sm text-gray-400'>What do you feel like watching?</p>
                      {SUGGESTIONS.map(s => (
                        <button
                          key={s}
                          onClick={() => send(s)}
                          className='block w-full px-3 py-2 text-left text-sm text-gray-300 border border-white/10 hover:bg-white/5 rounded-md transition-colors cursor-pointer'
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  )}

                  {messages.map((message, i) => (
                    <div key={i} className='space-y-2'>
                      <p
                        className={`w-fit max-w-[85%] px-3 py-2 text-sm rounded-2xl whitespace-pre-wrap break-words ${
                          message.role === 'user' ? 'ml-auto bg-red-600' : 'bg-[#262626]'
                        }`}
                      >
                        {message.content}
                      </p>
                      {message.items.map(item => <ChatCard key={`${item.type}-${item.id}`} item={item} />)}
                    </div>
                  ))}

                  {chat.isPending && (
                    <p role='status' className='w-fit px-3 py-2 text-sm text-gray-400 bg-[#262626] rounded-2xl animate-pulse'>
                      Looking for something good...
                    </p>
                  )}
                  {chat.error && <p role='alert' className='text-xs text-red-400'>{chat.error.message}</p>}
                </div>

                <form onSubmit={onSubmit} className='flex items-center gap-2 p-3 border-t border-white/10'>
                  <input
                    value={input}
                    onChange={e => setInput(e.target.value)}
                    maxLength={MAX_LENGTH}
                    placeholder='Ask about movies...'
                    aria-label='Message'
                    className='flex-1 min-w-0 px-4 py-2 text-base sm:text-sm bg-[#1c1c1c] rounded-full outline-none focus:ring-1 focus:ring-red-600 placeholder:text-gray-500'
                  />
                  <button
                    disabled={!input.trim() || chat.isPending}
                    className='h-9 w-9 shrink-0 flex items-center justify-center rounded-full bg-red-600 hover:bg-red-500 disabled:opacity-40 disabled:cursor-default transition-colors cursor-pointer'
                    aria-label='Send'
                  >
                    <ArrowUp size={18} />
                  </button>
                </form>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
