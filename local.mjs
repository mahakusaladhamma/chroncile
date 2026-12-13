import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { watch } from 'node:fs';

// node local.mjs [--port 4173] [--live]
// --live reloads open pages when index.html, src/ or scenarios/ change (for quick UI iteration).
const host = '127.0.0.1';
const args = process.argv.slice(2);
const port = Number(args[args.indexOf('--port') + 1]) > 0 && args.includes('--port') ? Number(args[args.indexOf('--port') + 1]) : 4173;
const live = args.includes('--live');
const assets = new Map([
  ['/', ['index.html','text/html']],
  ['/index.html', ['index.html','text/html']],
  ['/scenarios/oneshots.json', ['scenarios/oneshots.json','application/json']],
  ['/manifest.webmanifest', ['manifest.webmanifest','application/manifest+json']],
  ['/sw.js', ['sw.js','text/javascript']],
  // The website pages that GitHub Pages serves next to the app.
  ...['downloads','features','faq'].map(page => [`/${page}.html`, [`${page}.html`, 'text/html']]),
  ['/site/site.css', ['site/site.css','text/css']],
  ['/site/site.js', ['site/site.js','text/javascript']],
  ['/site/theme.js', ['site/theme.js','text/javascript']],
  ['/icons/icon.svg', ['icons/icon.svg','image/svg+xml']],
  ...[180, 192, 512].map(size => [`/icons/icon-${size}.png`, [`icons/icon-${size}.png`, 'image/png']]),
  // Every script and stylesheet in src/, so new modules need no list here.
  ...(await readdir(new URL('./src/',import.meta.url))).filter(name => /^[\w-]+\.(?:js|css)$/u.test(name))
    .map(name => ['/src/' + name, ['src/' + name, name.endsWith('.css') ? 'text/css' : 'text/javascript']])
]);
const listeners = new Set();
if (live) {
  let timer = null;
  const changed = () => { clearTimeout(timer); timer = setTimeout(() => { for (const res of listeners) res.write('data: reload\n\n'); }, 150); };
  for (const path of ['./src/','./scenarios/']) watch(new URL(path,import.meta.url), changed);
  watch(new URL('./index.html',import.meta.url), changed);
}
const reloader = '<script>new EventSource("/__live").onmessage = () => location.reload();</script>';
const server = createServer(async (req,res) => {
  if (req.headers.host !== host + ':' + port || !['GET','HEAD'].includes(req.method)) { res.writeHead(403).end(); return; }
  const route = (req.url || '').split('?')[0];
  if (live && route === '/__live') {
    res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store','Connection':'keep-alive'});
    res.write(': live\n\n');
    listeners.add(res);
    req.on('close',() => listeners.delete(res));
    return;
  }
  const asset = assets.get(route);
  if (!asset) { res.writeHead(404).end(); return; }
  try {
    let bytes = await readFile(new URL('./' + asset[0],import.meta.url));
    if (live && asset[0] === 'index.html') bytes = Buffer.from(bytes.toString('utf8').replace('</body>', reloader + '</body>'));
    res.writeHead(200,{'Content-Type':asset[1] + '; charset=utf-8','Content-Length':bytes.length,'X-Content-Type-Options':'nosniff','Cache-Control':'no-store'});
    res.end(req.method === 'HEAD' ? undefined : bytes);
  } catch { res.writeHead(500).end(); }
});
server.listen(port,host,() => console.log('ChronicleDesk: http://' + host + ':' + port + '/' + (live ? ' with live reload' : '') + ' (Ctrl+C to stop)'));
server.on('error',error => { console.error(error.code === 'EADDRINUSE' ? 'Port ' + port + ' is already in use.' : error.message); process.exitCode = 1; });
