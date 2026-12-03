import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const host = '127.0.0.1';
const port = 4173;
const assets = new Map([
  ['/', ['index.html','text/html']],
  ['/index.html', ['index.html','text/html']],
  ['/scenarios/oneshots.json', ['scenarios/oneshots.json','application/json']],
  ['/src/desk.css', ['src/desk.css','text/css']],
  ...['desk','v20-dice','v20-sheets','chronicle-turns','chronicle-canon','chronicle-backup','storyteller-provider','v20-reference'].map(name =>
    ['/src/' + name + '.js', ['src/' + name + '.js','text/javascript']])
]);
const server = createServer(async (req,res) => {
  if (req.headers.host !== host + ':' + port || !['GET','HEAD'].includes(req.method)) { res.writeHead(403).end(); return; }
  const route = (req.url || '').split('?')[0];
  const asset = assets.get(route);
  if (!asset) { res.writeHead(404).end(); return; }
  try {
    const bytes = await readFile(new URL('./' + asset[0],import.meta.url));
    res.writeHead(200,{'Content-Type':asset[1] + '; charset=utf-8','Content-Length':bytes.length,'X-Content-Type-Options':'nosniff','Cache-Control':'no-store'});
    res.end(req.method === 'HEAD' ? undefined : bytes);
  } catch { res.writeHead(500).end(); }
});
server.listen(port,host,() => console.log('ChronicleDesk: http://' + host + ':' + port + '/ (Ctrl+C to stop)'));
server.on('error',error => { console.error(error.code === 'EADDRINUSE' ? 'Port 4173 is already in use.' : error.message); process.exitCode = 1; });
