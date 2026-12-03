import { readFileSync, writeFileSync } from 'node:fs';
const read = name => readFileSync(new URL(name, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const page = read('./index.html');
const cssLink = /<link rel="stylesheet" href="(\.\/src\/[a-z.-]+)(?:\?v=[0-9.]+)?">/g;
const jsLinks = /<script src="(\.\/src\/[a-z0-9.-]+\.js)(?:\?v=[0-9.]+)?" defer><\/script>/g;
const scripts = [...page.matchAll(jsLinks)];
if ([...page.matchAll(cssLink)].length !== 1 || scripts.length < 4) throw Error('Unexpected root asset layout.');
const js = scripts.map(([,src]) => read(src)).join("\n\n");
const css = read([...page.matchAll(cssLink)][0][1]);
if (/<\/script\b/i.test(js) || /<\/style\b/i.test(css)) throw Error('Unsafe inline asset delimiter.');
let first = true;
const scenarioData = JSON.stringify(JSON.parse(read('./scenarios/oneshots.json'))).replace(/</g, '\\u003c');
const scenarioSlot = '<!-- ONESHOTS_DATA -->';
if (!page.includes(scenarioSlot)) throw Error('Oneshot data slot is missing.');
const standalone = page.replace(scenarioSlot, () => '<script id="oneshots-data" type="application/json">' + scenarioData + '</script>').replace(cssLink, () => '<style>\n' + css + '</style>').replace(jsLinks, () => {
  if (!first) return ''; first = false;
  return '<script>\n' + js + '</script>';
});
if (!process.argv.includes('--check')) writeFileSync(new URL('./ChronicleDesk-Standalone.html', import.meta.url), standalone);
