const fallback = new Map<string, string>()
export function read<T>(key: string, def: T): T {
  try {
    return JSON.parse(fallback.get(key) ?? localStorage.getItem(key) ?? 'null') ?? def
  } catch {
    return def
  }
}
export function store(key: string, value: unknown) {
  const data = JSON.stringify(value)
  fallback.set(key, data)
  try {
    localStorage.setItem(key, data)
    return true
  } catch {
    return false
  }
}
let timer: number
export function notice(s: string) {
  const n = document.querySelector<HTMLElement>('#notice')!
  n.textContent = s
  n.hidden = false
  clearTimeout(timer)
  timer = window.setTimeout(() => (n.hidden = true), 3500)
}
export function parseKeys(input: unknown, known: Set<string>) {
  if (
    !Array.isArray(input) ||
    input.length > 5000 ||
    input.some((x) => typeof x !== 'string' || x.length > 180)
  )
    throw Error('Invalid bookmark list')
  return [...new Set<string>(input.filter((x) => known.has(x)))]
}
