import { lazy, Suspense, useState } from 'react'
import { AnimatePresence } from 'framer-motion'
import { ClockCheck, ClockPlus } from 'lucide-react'
import HeartIcon from '../assets/Icons/HeartIcon'
import { useFavoritesContext } from '../context/FavoritesContext'
import { useWatchLaterContext } from '../context/WatchLaterContext'
import type { ChatPick } from '../api/chat'

const MovieModal = lazy(() => import('./MovieModal'))

const TYPE_LABEL = { movie: 'Movie', series: 'TV Series', cartoon: 'Cartoon' }

export default function ChatCard({ item }: { item: ChatPick }) {
  const [isOpen, setIsOpen] = useState(false)
  const { toggle, isFavorite } = useFavoritesContext()
  const { toggle: toggleWatchLater, isWatchLater } = useWatchLaterContext()
  const liked = isFavorite(item)
  const savedForLater = isWatchLater(item)

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <Suspense fallback={null}>
            <MovieModal item={item} onClose={() => setIsOpen(false)} />
          </Suspense>
        )}
      </AnimatePresence>

      <div className='flex items-center bg-[#1c1c1c] hover:bg-[#262626] rounded-md overflow-hidden transition-colors'>
        <button onClick={() => setIsOpen(true)} className='flex flex-1 min-w-0 items-center gap-3 text-left cursor-pointer'>
          <span className='relative w-12 h-[72px] shrink-0 bg-[#2a2a2a]'>
            {item.poster && <img src={item.poster} alt='' className='w-full h-full object-cover' />}
            <img src='/tmdb-logo.svg' alt='TMDB' className='absolute bottom-1 left-1 w-8 opacity-80' />
          </span>
          <span className='min-w-0 py-1.5'>
            <span className='block text-sm font-semibold text-white truncate'>{item.title}</span>
            <span className='block text-xs text-gray-500'>{item.year} · {TYPE_LABEL[item.type]}</span>
            <span className='block text-xs text-gray-400 line-clamp-2'>{item.reason}</span>
          </span>
        </button>
        <div className='flex flex-col mx-2 shrink-0'>
          <button
            onClick={() => toggle(item)}
            className='p-2 rounded-full hover:bg-white/10 transition-colors cursor-pointer'
            aria-label={liked ? 'Remove from favorites' : 'Add to favorites'}
          >
            <HeartIcon filled={liked} />
          </button>
          <button
            onClick={() => toggleWatchLater(item)}
            className='p-2 rounded-full hover:bg-white/10 transition-colors cursor-pointer'
            aria-label={savedForLater ? 'Remove from watch later' : 'Add to watch later'}
          >
            {savedForLater
              ? <ClockCheck size={16} className='text-red-600' />
              : <ClockPlus size={16} className='text-white' />}
          </button>
        </div>
      </div>
    </>
  )
}
