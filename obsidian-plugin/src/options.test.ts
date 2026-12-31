import { describe, expect, it } from 'vitest'
import { BlockError, parseOptions, pickVehicles } from './options'

describe('parseOptions', () => {
  it('defaults to a table of every vehicle', () => {
    expect(parseOptions('')).toEqual({ view: 'table', vehicle: null })
  })

  it('reads options in any order, ignoring blank lines and extra spaces', () => {
    expect(parseOptions('\n  vehicle :  2024 Honda \r\n\nview:car\n')).toEqual({
      view: 'car',
      vehicle: '2024 Honda',
    })
  })

  it.each([
    ['view: grid', '"grid" isn\'t a view'],
    ['colour: red', '"colour" isn\'t an option'],
    ['Odyssey', 'Write "Odyssey" as'],
    ['vehicle:', 'Add a name'],
    ['view: car', 'needs a vehicle'],
  ])('names the problem in "%s"', (source, message) => {
    expect(() => parseOptions(source)).toThrow(BlockError)
    expect(() => parseOptions(source)).toThrow(message)
  })
})

describe('pickVehicles', () => {
  const vehicles = [{ name: '2024 Honda Odyssey' }, { name: '2019 Toyota Corolla' }]

  it('returns every vehicle without a name', () => {
    expect(pickVehicles(vehicles, null)).toEqual(vehicles)
  })

  it('matches part of a name in any case', () => {
    expect(pickVehicles(vehicles, 'odyssey')).toEqual([vehicles[0]])
  })

  it('names the problem when none or several match', () => {
    expect(() => pickVehicles(vehicles, 'Civic')).toThrow('No vehicle matches "Civic".')
    expect(() => pickVehicles(vehicles, '20')).toThrow(
      '"20" matches 2024 Honda Odyssey and 2019 Toyota Corolla.',
    )
  })
})
