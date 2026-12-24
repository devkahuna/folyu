/** The agency's own color on its client page: which text can be read on it, and how it looks next to white. */
export const isHex = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)

const channel = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
export function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16) / 255))
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}
export const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x! + 0.05) / (y! + 0.05)
}

const INK = '#1A1A1A'
/** Colors for the client page. A pale brand color keeps its fill and gets dark text, a dark outline and dark links. */
export function pageColors(brand: string | null): { fill: string; text: string; edge: string; link: string } {
  const fill = isHex(brand) ? brand : INK
  const text = contrast(fill, '#FFFFFF') >= 4.5 ? '#FFFFFF' : contrast(fill, INK) >= 4.5 ? INK : '#FFFFFF'
  const seen = contrast(fill, '#FFFFFF') >= 3
  return { fill, text, edge: seen ? fill : INK, link: contrast(fill, '#FFFFFF') >= 4.5 ? fill : INK }
}
