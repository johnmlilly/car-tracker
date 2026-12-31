import type { Vehicle } from '../../shared/api'

export interface BlockOptions {
  view: 'table' | 'car'
  /** Part of a vehicle name; null shows every vehicle. */
  vehicle: string | null
}

/** A problem the note's owner can fix, shown in place of the block. */
export class BlockError extends Error {}

/** Reads a block's `name: value` lines. Throws `BlockError` naming the first problem. */
export function parseOptions(source: string): BlockOptions {
  const options: BlockOptions = { view: 'table', vehicle: null }
  for (const line of source.split('\n').map((l) => l.trim())) {
    if (line === '') continue
    const colon = line.indexOf(':')
    if (colon === -1) throw new BlockError(`Write "${line}" as "option: value".`)
    const name = line.slice(0, colon).trim()
    const value = line.slice(colon + 1).trim()
    if (name === 'view') {
      if (value !== 'table' && value !== 'car') {
        throw new BlockError(`"${value}" isn't a view. Use table or car.`)
      }
      options.view = value
    } else if (name === 'vehicle') {
      if (value === '') throw new BlockError('Add a name after "vehicle:".')
      options.vehicle = value
    } else {
      throw new BlockError(`"${name}" isn't an option. Use view or vehicle.`)
    }
  }
  if (options.view === 'car' && options.vehicle === null) {
    throw new BlockError('The car view needs a vehicle, such as "vehicle: Odyssey".')
  }
  return options
}

/** The vehicles a block shows. Throws `BlockError` unless a given name matches exactly one. */
export function pickVehicles<T extends Pick<Vehicle, 'name'>>(vehicles: T[], name: string | null): T[] {
  if (name === null) return vehicles
  const matches = vehicles.filter((v) => v.name.toLowerCase().includes(name.toLowerCase()))
  if (matches.length === 1) return matches
  throw new BlockError(
    matches.length === 0
      ? `No vehicle matches "${name}".`
      : `"${name}" matches ${matches.map((v) => v.name).join(' and ')}. Use more of the name.`,
  )
}
