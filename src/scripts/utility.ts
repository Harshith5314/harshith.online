import { simple, analyze } from '../lib/utility'
import { notice, read, store } from '../lib/storage'
const get = <T extends HTMLElement = HTMLElement>(k: string) => document.getElementById(k) as T
const k = get('utility')?.dataset.tool
const a = get<HTMLTextAreaElement>('a'),
  b = get<HTMLTextAreaElement>('b'),
  out = get('output'),
  rev = get<HTMLInputElement>('reverse')
const samples: Record<string, string[]> = {
  json: ['{"role":"developer","active":true}'],
  csv: ['[{"city":"Hyderabad","openings":4}]'],
  base64: ['Hello, ప్రపంచం'],
  url: ['cloud & AI'],
  timestamp: ['1704067200'],
  regex: ['Role 123 and 456', '\\d+'],
  markdown: ['## Study plan\n\n- **Day 1** Learn SQL'],
  diff: ['Study Java', 'Study Python'],
  count: ['Learn one thing today.'],
  qr: ['https://example.com/'],
  color: ['#58e6b0'],
}
if (k === 'resume-builder') {
  const paper = get('paper'),
    fields = Array.from(document.querySelectorAll<HTMLTextAreaElement>('.field')),
    template = get<HTMLSelectElement>('template'),
    compact = get<HTMLInputElement>('compact')
  function show() {
    paper.className = template.value + (compact.checked ? ' compact' : '')
    paper.replaceChildren()
    fields.forEach((f, i) => {
      if (i > 1 && f.value.trim()) {
        const h = document.createElement('h2')
        h.textContent = f.parentElement!.firstChild!.textContent
        paper.append(h)
      }
      if (f.value.trim() || i === 0) {
        const p = document.createElement(i ? 'p' : 'h2')
        p.textContent = f.value || (i === 0 ? 'Your name' : '')
        paper.append(p)
      }
    })
    const clone = paper.cloneNode(true) as HTMLElement
    clone.removeAttribute('id')
    clone.classList.add('measure', 'sheet')
    document.body.append(clone)
    get('warning').textContent =
      clone.offsetHeight > 1123
        ? 'Content exceeds one A4 page. Shorten sections or enable compact layout.'
        : ''
    clone.remove()
  }
  paper.classList.add('sheet')
  function fill(values: string[]) {
    fields.forEach((f, i) => (f.value = values[i] || ''))
    show()
  }
  get('utility').oninput = show
  get('saveDraft').onclick = () =>
    notice(
      store('resume', {
        values: fields.map((f) => f.value),
        style: template.value,
        compact: compact.checked,
      })
        ? 'Draft saved on this device'
        : 'Local save unavailable',
    )
  get('restore').onclick = () => {
    const data = read<{ values: string[]; style: string; compact: boolean } | null>('resume', null)
    if (data && Array.isArray(data.values) && data.values.every((x) => typeof x === 'string')) {
      template.value = data.style
      compact.checked = data.compact
      fill(data.values)
    } else notice('No saved draft')
  }
  get('delete').onclick = () => {
    store('resume', null)
    try {
      localStorage.removeItem('resume')
    } catch {}
    notice('Draft deleted')
  }
  get('reset').onclick = () => {
    template.selectedIndex = 0
    compact.checked = false
    fill([])
  }
  get('example').onclick = () =>
    fill([
      'Alex Example',
      'alex@example.com',
      'Junior developer',
      'B.Tech in IT',
      'Volunteer coding mentor',
      'Built a book search tool in Python.',
      'Python, SQL',
      '',
    ])
  get('run').onclick = () => window.print()
  show()
} else if (k) {
  let worker: Worker | undefined,
    cycle = 0
  const pdf = get<HTMLInputElement>('pdf')
  if (pdf)
    pdf.onchange = async () => {
      const file = pdf.files?.[0]
      if (!file) return
      const ticket = ++cycle
      a.value = ''
      out.textContent = 'Reading PDF…'
      try {
        if (file.size > 5000000) throw Error()
        const lib = await import('pdfjs-dist')
        lib.GlobalWorkerOptions.workerSrc = (
          await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
        ).default
        const doc = await lib.getDocument({
          data: await file.arrayBuffer(),
          isEvalSupported: false,
          useWorkerFetch: false,
        }).promise
        let text = ''
        try {
          if (doc.numPages > 15) throw Error()
          for (let n = 1; n <= doc.numPages; n++) {
            const page = await doc.getPage(n)
            text +=
              (await page.getTextContent()).items.map((x) => ('str' in x ? x.str : '')).join(' ') + '\n'
            if (text.length > 100000) throw Error()
          }
        } finally {
          await doc.destroy()
        }
        if (!text.trim()) throw Error()
        if (cycle === ticket) {
          a.value = text
          out.textContent = 'Text extracted. Check formatting before analysis.'
        }
      } catch {
        if (ticket === cycle) out.textContent = 'Unable to extract text. Paste the resume manually.'
      }
    }
  function clear() {
    cycle++
    worker?.terminate()
    a.value = ''
    if (b) b.value = ''
    if (pdf) pdf.value = ''
    if (rev) rev.checked = false
    out.replaceChildren()
  }
  get('reset').onclick = clear
  get('example').onclick = () => {
    clear()
    const v = samples[k] || ['Education and projects in Python and SQL', 'Python SQL Git Docker']
    a.value = v[0]
    if (b) b.value = v[1]
  }
  get('run').onclick = async () => {
    const ticket = ++cycle
    worker?.terminate()
    out.replaceChildren()
    try {
      const x = a.value,
        y = b?.value || ''
      if (!x.trim() || x.length > 100000 || y.length > 100000)
        throw Error('Enter 1 to 100,000 characters.')
      if (k === 'regex') {
        if (!y || y.length > 500) throw Error('Enter a pattern up to 500 characters.')
        const w = (worker = new Worker(new URL('./regex.worker.ts', import.meta.url), {
          type: 'module',
        }))
        // Start the execution deadline only after the worker has loaded.
        // Slow devices get a separate, finite initialization timeout.
        let timer = window.setTimeout(() => {
          w.terminate()
          if (cycle === ticket) out.textContent = 'Regex worker could not start. Please retry.'
        }, 10000)
        w.onmessage = (e) => {
          clearTimeout(timer)
          if (cycle !== ticket) {
            w.terminate()
            return
          }
          if (e.data?.ready === true) {
            timer = window.setTimeout(() => {
              w.terminate()
              if (cycle === ticket) out.textContent = 'Pattern stopped after 1 second.'
            }, 1000)
            w.postMessage({ pattern: y, text: x })
          } else {
            w.terminate()
            out.textContent = String(e.data)
          }
        }
        w.onerror = (e) => {
          e.preventDefault()
          clearTimeout(timer)
          w.terminate()
          if (cycle === ticket) out.textContent = 'Regex worker failed. Please retry.'
        }
      } else if (k === 'markdown') {
        const [{ marked }, { default: purify }] = await Promise.all([
          import('marked'),
          import('dompurify'),
        ])
        if (ticket === cycle)
          out.innerHTML = purify.sanitize(marked.parse(x, { async: false }), {
            ALLOWED_TAGS: [
              'h1',
              'h2',
              'h3',
              'p',
              'ul',
              'ol',
              'li',
              'strong',
              'em',
              'code',
              'pre',
              'br',
              'blockquote',
            ],
            ALLOWED_ATTR: [],
          })
      } else if (k === 'diff') {
        if (x.length + y.length > 20000) throw Error('Use up to 20,000 combined characters.')
        const parts = (await import('diff')).diffWordsWithSpace(x, y, { timeout: 500 })
        if (!parts) throw Error('Comparison too large.')
        if (ticket !== cycle) return
        for (const part of parts) {
          const tag = document.createElement(part.added ? 'ins' : part.removed ? 'del' : 'span')
          tag.textContent = part.value
          out.append(tag)
        }
      } else if (k === 'qr') {
        if (x.length > 1000) throw Error('Use 1,000 characters or fewer.')
        const src = await (await import('qrcode')).default.toDataURL(x, { width: 320 })
        if (ticket !== cycle) return
        const img = new Image()
        img.alt = 'Generated QR code'
        img.src = src
        const link = document.createElement('a')
        link.download = 'qr.png'
        link.href = src
        link.textContent = 'Download PNG'
        out.append(img, link)
      } else if (k === 'resume-analyzer' || k === 'keyword-matcher') out.textContent = analyze(x, y)
      else out.textContent = simple(k, x, rev?.checked)
    } catch (err) {
      if (cycle === ticket) out.textContent = 'Check input · ' + (err as Error).message
    }
  }
}
