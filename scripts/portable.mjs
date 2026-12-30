import { readFile, writeFile } from 'node:fs/promises';

let page = await readFile('dist/index.html', 'utf8');
const script = page.match(/<script\b[^>]*\bsrc="([^"]+)"[^>]*><\/script>/);
const stylesheet = page.match(/<link\b[^>]*\brel="stylesheet"[^>]*\bhref="([^"]+)"[^>]*>/);
if (!script || !stylesheet) throw new Error('В сборке должны быть JavaScript и CSS');

const readAsset = path => readFile(new URL(path.replace(/^\//, ''), new URL('../dist/', import.meta.url)), 'utf8');
const [js, css] = await Promise.all([readAsset(script[1]), readAsset(stylesheet[1])]);
page = page.replace(script[0], () => '<script type="module">' + js.replace(/<\/script/gi, '<\\/script') + '</script>');
page = page.replace(stylesheet[0], () => '<style>' + css + '</style>');
const licenses = [
  'react/LICENSE',
  'react-dom/LICENSE',
  'scheduler/LICENSE',
  'tone/LICENSE.md',
  'standardized-audio-context/LICENSE',
  'automation-events/LICENSE',
  '@babel/runtime/LICENSE',
  'tslib/LICENSE.txt'
];
const notices = await Promise.all(licenses.map(async path =>
  path + '\n' + await readFile(new URL('../node_modules/' + path, import.meta.url), 'utf8')
));
const notice = notices.join('\n\n').replaceAll('-->', '-- >');
page = page.replace('</body>', () => '<!-- Third-party licenses\n' + notice + '\n-->\n</body>');
await writeFile('dist/zond.html', page);
