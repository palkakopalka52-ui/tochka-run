// Rebuild the local vector basemap. Source OSM via OpenFreeMap/OpenMapTiles, ODbL.
import { VectorTile } from '@mapbox/vector-tile'
import { PbfReader } from 'pbf'
import fs from 'node:fs'
import { gzipSync } from 'node:zlib'
const tiles = {}
const url = (await fetch('https://tiles.openfreemap.org/planet').then((r) => r.json())).tiles[0]
for (let x = 4994; x <= 5005; x++)
  for (let y = 2869; y <= 2877; y++) {
    const id = x + '-' + y
    const cache = '.tools/map/' + id + '.pbf'
    let bytes
    if (fs.existsSync(cache)) bytes = fs.readFileSync(cache)
    else {
      const r = await fetch(url.replace('{z}', '13').replace('{x}', x).replace('{y}', y))
      if (!r.ok) throw Error('Map tile ' + id + ' unavailable')
      bytes = new Uint8Array(await r.arrayBuffer())
    }
    const layers = new VectorTile(new PbfReader(bytes)).layers
    const paths = {},
      names = []
    for (const layer of [
      'landuse',
      'landcover',
      'waterway',
      'water',
      'transportation',
      'transportation_name',
    ]) {
      const l = layers[layer]
      for (let i = 0; i < (l?.length ?? 0); i++) {
        const f = l.feature(i),
          p = f.properties,
          c = p.class
        let key = layer
        if (layer === 'landuse') {
          if (['pitch', 'stadium', 'park', 'cemetery', 'theme_park'].includes(c)) key = 'green'
          else if (['industrial', 'railway', 'garages', 'commercial'].includes(c)) key = 'industrial'
          else continue
        }
        if (layer === 'landcover') key = c === 'wood' ? 'forest' : 'green'
        if (layer === 'transportation') {
          if (['primary', 'secondary', 'trunk', 'motorway'].includes(c)) key = 'main'
          else if (['minor', 'tertiary', 'service', 'rail', 'path'].includes(c)) key = c
          else continue
        }
        for (let line of f.loadGeometry()) {
          if (line.length < 2) continue
          if (layer === 'transportation_name') {
            if (!p.name || !['primary', 'secondary', 'trunk', 'tertiary'].includes(c)) continue
            const a = line[0],
              b = line.at(-1),
              d = Math.hypot(a.x - b.x, a.y - b.y)
            if (d < 840) continue
            let m = Math.floor(line.length / 2),
              from = line[m - 1],
              to = line[m]
            const angle = Math.atan((to.y - from.y) / (to.x - from.x))
            names.push([
              p.name
                .replace('улица ', 'ул. ')
                .replace(' улица', ' ул.')
                .replace('проспект', 'пр-т')
                .replace('переулок', 'пер.'),
              Math.round((from.x + to.x) / 2),
              Math.round((to.y + from.y) / 2),
              Math.round(angle * 100) / 100,
              c === 'tertiary' ? 0 : 1,
            ])
          } else {
            let d = 'M' + line.map((p) => p.x + ',' + p.y).join(' ')
            if (f.type === 3) d += 'Z'
            paths[key] = (paths[key] ?? '') + d
          }
        }
      }
    }
    tiles[id] = { paths, names }
  }
fs.mkdirSync('public/map', { recursive: true })
fs.writeFileSync('public/map/rostov.gz', gzipSync(JSON.stringify(tiles), { level: 9 }))
