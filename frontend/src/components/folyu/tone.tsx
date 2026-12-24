import { cn } from '@/lib/cn'
import { TONE_NAMES, type Tone } from '@folyu/shared/types'

export const TONE_WEIGHT: Record<Tone, string> = { friendly: 'font-friendly', standard: 'font-standard', firm: 'font-firm', final: 'font-final' }

/** The heavier the word, the firmer the message. Only Final is red. */
export const TonePill = ({ tone, className }: { tone: Tone; className?: string }) => <span className={cn('pill', TONE_WEIGHT[tone], tone === 'final' && 'pill-final', className)}>{TONE_NAMES[tone]}</span>
