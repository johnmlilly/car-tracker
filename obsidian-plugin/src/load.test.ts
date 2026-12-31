import { describe, expect, it } from 'vitest'
import type { Read, Reading } from './client'
import { loadCars } from './load'

const VEHICLES = { vehicles: [{ id: 1, name: '2024 Honda Odyssey' }, { id: 2, name: '2019 Toyota Corolla' }] }
const fresh = (data: object, readAt = 100): Reading<unknown> => ({ data, readAt, problem: null })

function reader(answers: Record<string, Reading<unknown>>) {
  const paths: string[] = []
  const read = (async (path: string) => {
    paths.push(path)
    return answers[path]
  }) as Read
  return { read, paths }
}

describe('loadCars', () => {
  const all = {
    '/api/vehicles': fresh(VEHICLES),
    '/api/vehicles/1': fresh({ id: 'detail 1' }),
    '/api/vehicles/2': fresh({ id: 'detail 2' }),
    '/api/vehicles/1/service-records': fresh({ id: 'history 1' }),
  }

  it('loads every vehicle for the table, without history', async () => {
    const { read, paths } = reader(all)
    expect(await loadCars({ view: 'table', vehicle: null }, read)).toEqual({
      cars: [
        { detail: { id: 'detail 1' }, history: null },
        { detail: { id: 'detail 2' }, history: null },
      ],
      readAt: 100,
      problem: null,
    })
    expect(paths).toEqual(['/api/vehicles', '/api/vehicles/1', '/api/vehicles/2'])
  })

  it('loads one vehicle with its history for the car view', async () => {
    const { read, paths } = reader(all)
    expect(await loadCars({ view: 'car', vehicle: 'odyssey' }, read)).toMatchObject({
      cars: [{ detail: { id: 'detail 1' }, history: { id: 'history 1' } }],
    })
    expect(paths).toEqual(['/api/vehicles', '/api/vehicles/1', '/api/vehicles/1/service-records'])
  })

  it('reports the worst problem and the oldest time', async () => {
    const { read } = reader({
      ...all,
      '/api/vehicles/1': { data: {}, readAt: 30, problem: 'offline' },
      '/api/vehicles/2': { data: {}, readAt: 60, problem: 'rejected' },
    })
    expect(await loadCars({ view: 'table', vehicle: null }, read)).toMatchObject({ readAt: 30, problem: 'rejected' })
  })

  it.each(['/api/vehicles', '/api/vehicles/1', '/api/vehicles/1/service-records'])(
    'has nothing to show when %s has no data',
    async (path) => {
      const { read } = reader({ ...all, [path]: { data: null, problem: 'offline' } })
      expect(await loadCars({ view: 'car', vehicle: 'odyssey' }, read)).toEqual({ cars: null, problem: 'offline' })
    },
  )

  it('rejects when the name matches no vehicle', async () => {
    await expect(loadCars({ view: 'car', vehicle: 'Civic' }, reader(all).read)).rejects.toThrow('No vehicle matches')
  })
})
