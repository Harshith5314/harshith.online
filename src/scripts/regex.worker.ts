self.onmessage = ({ data }) => {
  try {
    const re = new RegExp(data.pattern, 'gu')
    const out = []
    for (const m of data.text.matchAll(re)) {
      out.push(m.index + ' · ' + m[0])
      if (out.length === 100) break
    }
    self.postMessage(out.join('\n') || 'No matches')
  } catch {
    self.postMessage('Invalid expression')
  }
}

self.postMessage({ ready: true })
