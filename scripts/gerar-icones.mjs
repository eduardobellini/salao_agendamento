// Gera uma versão enxuta da fonte Tabler Icons, só com os ícones usados no app.
// A fonte completa tem milhares de ícones (~550 KB) e deixava a abertura lenta.
//
// Roda sozinho antes de `npm run dev` e `npm run build`: basta usar um ícone novo
// no código que ele entra na fonte. Ícones cadastrados só no banco (coluna
// `servicos.icone`) são tratados em src/lib/icones.js.
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import subsetFont from 'subset-font'

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..')
const pacote = dirname(createRequire(import.meta.url).resolve('@tabler/icons-webfont/package.json'))
const destino = join(raiz, 'src/icones')

const cssCompleto = await readFile(join(pacote, 'dist/tabler-icons.min.css'), 'utf8')
const codigos = new Map(
  [...cssCompleto.matchAll(/\.ti-([a-z0-9-]+):before\{content:"\\([0-9a-f]+)"\}/g)].map(m => [m[1], m[2]]),
)

// Os nomes aparecem de várias formas (`ti-check`, icon="user", icon: 'calendar-user'),
// então vale qualquer palavra do código que seja nome de ícone. Sobram alguns a mais.
const arquivos = (await readdir(join(raiz, 'src'), { recursive: true }))
  .filter(f => /\.jsx?$/.test(f))
  .map(f => join(raiz, 'src', f))
arquivos.push(join(raiz, 'supabase/schema.sql'))

const usados = new Set()
for (const arquivo of arquivos) {
  for (const [palavra] of (await readFile(arquivo, 'utf8')).matchAll(/[a-z0-9]+(?:-[a-z0-9]+)*/g)) {
    const nome = palavra.replace(/^ti-/, '')
    if (codigos.has(nome)) usados.add(nome)
  }
}
const nomes = [...usados].sort()

const fonte = await subsetFont(
  await readFile(join(pacote, 'dist/fonts/tabler-icons.woff2')),
  nomes.map(n => String.fromCodePoint(parseInt(codigos.get(n), 16))).join(''),
  { targetFormat: 'woff2' },
)

const css = `/* Gerado por scripts/gerar-icones.mjs — não edite. Tabler Icons, licença MIT. */
@font-face{font-family:"tabler-icons";font-style:normal;font-weight:400;font-display:block;src:url("./tabler-icons.woff2") format("woff2")}
.ti{font-family:"tabler-icons" !important;speak:none;font-style:normal;font-weight:normal;font-variant:normal;text-transform:none;line-height:1;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale}
${nomes.map(n => `.ti-${n}:before{content:"\\${codigos.get(n)}"}`).join('\n')}
`

await mkdir(destino, { recursive: true })
await writeFile(join(destino, 'tabler-icons.woff2'), fonte)
await writeFile(join(destino, 'icones.css'), css)
await writeFile(join(destino, 'nomes.json'), JSON.stringify(nomes))
console.log(`Ícones: ${nomes.length} na fonte, ${(fonte.length / 1024).toFixed(1)} KB`)
