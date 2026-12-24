import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

/** Without our own text sizes in the list, `text-small` next to a text color would be taken for a color and dropped. */
const merge = extendTailwindMerge({ extend: { classGroups: { 'font-size': [{ text: ['title', 'amount', 'subtitle', 'body', 'small', 'draft'] }], 'font-weight': [{ font: ['friendly', 'standard', 'firm', 'final'] }] } } })
export const cn = (...inputs: ClassValue[]) => merge(clsx(inputs))
