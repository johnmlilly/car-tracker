import type { ServiceRecordsResponse, VehicleDetailResponse, VehiclesResponse } from '../../shared/api'
import type { Problem, Read, Reading } from './client'
import { pickVehicles, type BlockOptions } from './options'

export interface Car {
  detail: VehicleDetailResponse
  /** Null in the table view, which doesn't show history. */
  history: ServiceRecordsResponse | null
}

export type Loaded =
  | { cars: Car[]; readAt: number; problem: Problem | null }
  | { cars: null; problem: Problem | null }

const WORST_FIRST: Problem[] = ['rejected', 'server', 'offline']

/** One state for several responses: the worst problem, and the oldest time. */
function combine(readings: Reading<unknown>[]): { problem: Problem | null; readAt: number } {
  return {
    problem: WORST_FIRST.find((p) => readings.some((r) => r.problem === p)) ?? null,
    readAt: Math.min(...readings.map((r) => (r.data === null ? Infinity : r.readAt))),
  }
}

/** Reads what a block needs. Throws `BlockError` when its vehicle name doesn't match one vehicle. */
export async function loadCars(options: BlockOptions, read: Read): Promise<Loaded> {
  const list = await read<VehiclesResponse>('/api/vehicles')
  if (list.data === null) return { cars: null, problem: list.problem }

  const readings = await Promise.all(
    pickVehicles(list.data.vehicles, options.vehicle).map(({ id }) =>
      Promise.all([
        read<VehicleDetailResponse>(`/api/vehicles/${id}`),
        options.view === 'car' ? read<ServiceRecordsResponse>(`/api/vehicles/${id}/service-records`) : null,
      ]),
    ),
  )
  const { problem, readAt } = combine([list, ...readings.flat().filter((r) => r !== null)])
  const cars: Car[] = []
  for (const [detail, history] of readings) {
    if (detail.data === null || (history && history.data === null)) return { cars: null, problem }
    cars.push({ detail: detail.data, history: history?.data ?? null })
  }
  return { cars, readAt, problem }
}
