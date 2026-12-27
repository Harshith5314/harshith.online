export const base = import.meta.env.BASE_URL.replace(/\/?$/, '/')
export function href(p = '') {
  if (p.startsWith('https://')) return p
  const [path, anchor] = p.split('#')
  return (
    base +
    path +
    (path && !path.endsWith('/') && !path.includes('.') ? '/' : '') +
    (anchor ? '#' + anchor : '')
  )
}
