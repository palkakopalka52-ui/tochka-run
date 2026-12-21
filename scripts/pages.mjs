import { build } from 'vite'
import { readFile, writeFile, copyFile, readdir, mkdir } from 'node:fs/promises'
const outDir = 'dist-pages'
await build({
  mode: 'pages',
  base: '/tochka-run/',
  build: { outDir, emptyOutDir: true, sourcemap: false },
})
const dir = outDir + '/'
await writeFile(dir + '.nojekyll', '')
await mkdir(dir + 'map', { recursive: true })
await copyFile('data/places.json', dir + 'map/places.json')
const walkFile = (await readdir(dir + 'assets')).find((n) => /^walk-.*\.gz$/.test(n))
if (!walkFile) throw Error('Missing pedestrian network')
const licenses = await Promise.all(
  ['react', 'react-dom', 'scheduler', 'leaflet', 'lucide-react', '@fontsource-variable/manrope'].map(
    async (name) => name + '\n' + (await readFile('node_modules/' + name + '/LICENSE', 'utf8')),
  ),
)
const notice = `Точка · Демо для Ростова-на-Дону

Карта и пешеходная сеть © участники OpenStreetMap
https://www.openstreetmap.org/copyright
Карта OpenFreeMap https://openfreemap.org/ и © OpenMapTiles https://openmaptiles.org/
Данные о пешеходной сети из выгрузки OpenStreetMap France
https://download.openstreetmap.fr/extracts/russia/southern_federal_district/
Производные базы данных доступны под лицензией ODbL 1.0
https://opendatacommons.org/licenses/odbl/1-0/
Картография — ./map/rostov.gz
Ориентиры — ./map/places.json
Пешеходная сеть — ./assets/${walkFile}
Файлы .gz содержат JSON в gzip.

`
await writeFile(dir + 'NOTICE.txt', notice + licenses.join('\n\n'))
const index = dir + 'index.html'
const html = (await readFile(index, 'utf8')).replace(
  '<head>',
  `<head>
    <meta name="referrer" content="no-referrer">
    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'; worker-src 'self'">
    <link rel="license" href="./NOTICE.txt">`,
)
await writeFile(index, html)
