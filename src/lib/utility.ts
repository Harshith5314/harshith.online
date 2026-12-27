export function simple(key: string, a: string, reverse = false) {
  if (a.length > 100000) throw Error('Use at most 100,000 characters.')
  if (!a.trim()) throw Error('Enter a value to begin.')
  if (key === 'json') return JSON.stringify(JSON.parse(a), null, 2)
  if (key === 'csv') {
    const rows = JSON.parse(a)
    if (
      !Array.isArray(rows) ||
      !rows.length ||
      rows.some((r) => !r || typeof r !== 'object' || Array.isArray(r))
    )
      throw Error('Enter a JSON array of objects.')
    const cols = [...new Set(rows.flatMap((x) => Object.keys(x)))]
    if (!cols.length || cols.length * rows.length > 100000)
      throw Error('Supply between 1 and 100,000 cells.')
    function quote(x: unknown) {
      const s = typeof x === 'object' && x !== null ? JSON.stringify(x) : String(x ?? '')
      return (
        '"' +
        (typeof x === 'string' && /^(?:\s*[=+\-@]|[\t\r\n])/.test(s) ? "'" : '') +
        s.replaceAll('"', '""') +
        '"'
      )
    }
    return [cols, ...rows.map((x) => cols.map((c) => (Object.hasOwn(x, c) ? x[c] : '')))]
      .map((row) => row.map(quote).join(','))
      .join('\r\n')
  }
  if (key === 'base64')
    return reverse
      ? new TextDecoder('utf8', { fatal: true }).decode(Uint8Array.from(atob(a), (x) => x.charCodeAt(0)))
      : btoa(Array.from(new TextEncoder().encode(a), (x) => String.fromCharCode(x)).join(''))
  if (key === 'url') return reverse ? decodeURIComponent(a) : encodeURIComponent(a)
  if (key === 'timestamp') {
    if (/^-?\d+$/.test(a)) return new Date(Number(a) * (reverse ? 1 : 1000)).toISOString() + ' UTC'
    if (!/^\d{4}-\d\d-\d\dT.*(Z|[+-]\d\d:\d\d)$/.test(a) || !Number.isFinite(Date.parse(a)))
      throw Error('Use a Unix integer or ISO time with UTC offset.')
    return Date.parse(a) / (reverse ? 1 : 1000) + (reverse ? ' milliseconds' : ' seconds')
  }
  if (key === 'count') {
    const words = Array.from(new Intl.Segmenter(undefined, { granularity: 'word' }).segment(a)).filter(
      (x) => x.isWordLike,
    ).length
    let chars = 0
    for (const _ of new Intl.Segmenter().segment(a)) chars++
    return words + ' words · ' + chars + ' characters'
  }
  if (key === 'color') {
    const hex = /^#?([a-f0-9]{6})$/i.exec(a.trim())
    const rgb = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i.exec(a.trim())
    if (hex)
      return (
        'rgb(' +
        hex[1]
          .match(/../g)!
          .map((x) => parseInt(x, 16))
          .join(', ') +
        ')'
      )
    if (rgb && rgb.slice(1).every((x) => Number(x) < 256))
      return (
        '#' +
        rgb
          .slice(1)
          .map((x) => Number(x).toString(16).padStart(2, '0'))
          .join('')
      )
    throw Error('Use #RRGGBB or rgb(0, 128, 255).')
  }
  throw Error('Unsupported conversion')
}
export function analyze(a: string, b: string) {
  const tokens = (x: string) =>
    new Set(
      x
        .toLowerCase()
        .match(/[\p{L}\p{N}][\p{L}\p{N}+#.-]*/gu)
        ?.map((t) => t.replace(/[.-]+$/, ''))
        .filter(
          (t) =>
            t.length > 1 &&
            ![
              'the',
              'and',
              'to',
              'of',
              'an',
              'or',
              'in',
              'is',
              'for',
              'with',
              'we',
              'are',
              'our',
              'as',
              'you',
              'at',
              'on',
            ].includes(t),
        ),
    )
  const have = tokens(a),
    want = [...tokens(b)]
  if (!want.length || !have.size) throw Error('Supply both resume text and job description keywords.')
  const match = want.filter((x) => have.has(x)),
    missing = want.filter((x) => !have.has(x))
  const sections = ['education', 'experience', 'projects', 'skills'].filter((k) => !have.has(k))
  return [
    'Keyword estimate · ' + Math.round((match.length * 100) / want.length) + '%',
    match.length +
      ' matched / ' +
      want.length +
      ' unique job terms × 100, rounded. Common words excluded.',
    'Matched · ' + (match.join(', ') || 'None'),
    'Missing · ' + (missing.join(', ') || 'None'),
    'Section names to review · ' + (sections.join(', ') || 'None'),
    'Include missing skills only when you can demonstrate them. Add a concrete project outcome. This heuristic cannot predict employer screening.',
  ].join('\n\n')
}
