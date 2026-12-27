import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
export async function serve(root = 'dist', prefix = '/', port = 0) {
  const dir = path.resolve(root)
  const headers = Object.fromEntries(
    fs
      .readFileSync(dir + '/_headers', 'utf8')
      .split('/_astro/')[0]
      .split('\n')
      .filter((l) => l.includes(':'))
      .map((l) => [l.trim().split(':')[0], l.slice(l.indexOf(':') + 1).trim()]),
  )
  let disconnected = false
  const s = http.createServer((req, res) => {
    if (disconnected) {
      req.socket.destroy()
      return
    }
    let p = new URL(req.url, 'http://localhost').pathname
    if (!p.startsWith(prefix)) {
      res.writeHead(404)
      return res.end()
    }
    let file = path.resolve(dir, p.slice(prefix.length) || '.')
    if (!file.startsWith(dir + '/') && file !== dir) return res.end()
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file += '/index.html'
    const ok = fs.existsSync(file)
    if (!ok) file = dir + '/404.html'
    const type =
      {
        html: 'text/html',
        css: 'text/css',
        js: 'text/javascript',
        mjs: 'text/javascript',
        svg: 'image/svg+xml',
        png: 'image/png',
        webmanifest: 'application/manifest+json',
        xml: 'application/xml',
        pdf: 'application/pdf',
        webp: 'image/webp',
      }[file.split('.').pop()] || 'text/plain'
    res.writeHead(ok ? 200 : 404, {
      ...headers,
      ...(p.includes('/_astro/') ? { 'Cache-Control': 'public,max-age=31536000,immutable' } : {}),
      'Content-Type': type,
    })
    fs.createReadStream(file).pipe(res)
  })
  await new Promise((r) => s.listen(port, '127.0.0.1', r))
  return {
    disconnect: (v) => {
      disconnected = v
    },
    url: 'http://127.0.0.1:' + s.address().port + prefix,
    close: () => s.close(),
  }
}
export const chrome = process.env.CHROME_PATH
export const options = {
  executablePath: chrome,
  headless: true,
  args: ['--disable-gpu', '--disable-dev-shm-usage'],
}
