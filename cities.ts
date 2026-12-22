import catalog from './data/cities.json' with { type: 'json' }
import { center, distance, type Point } from './shared.ts'

export type City = Point & { name: string; region: string }

// Keep the original route origin when refreshing the catalog. See data/cities.md.
const original = catalog.find((city) => city.name === 'Ростов-на-Дону')!
export const rostov: City = { ...original, ...center }
export const cities: City[] = catalog.map((city) => (city === original ? rostov : city))

export function nearestCity(p: Point): City {
  let closest = rostov
  let best = Infinity
  for (const city of cities) {
    const meters = distance(p, city)
    if (meters < best) {
      closest = city
      best = meters
    }
  }
  return closest
}

function normalize(text: string) {
  return text
    .toLowerCase()
    .replaceAll('ё', 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

const index = cities.map((city) => ({
  city,
  name: normalize(city.name),
  region: normalize(city.region),
}))

export function searchCities(query: string): City[] {
  const term = normalize(query)
  if (!term) return cities.slice()
  const words = term.split(' ')
  const exact: City[] = []
  const prefix: City[] = []
  const partial: City[] = []
  const regional: City[] = []
  const inRegion: City[] = []
  for (const { city, name, region } of index) {
    if (region === term) inRegion.push(city)
    if (name === term) exact.push(city)
    else if (name.startsWith(term)) prefix.push(city)
    else if (name.includes(term)) partial.push(city)
    else if (words.every((word) => name.includes(word) || region.includes(word))) regional.push(city)
  }
  if (!exact.length && inRegion.length) return inRegion
  // Avoid listing an entire oblast when the request already matches a city name.
  return exact.length || prefix.length || partial.length ? exact.concat(prefix, partial) : regional
}
