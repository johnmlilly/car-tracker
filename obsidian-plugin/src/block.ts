import type { Client } from './client'
import { loadCars, type Loaded } from './load'
import { BlockError, parseOptions } from './options'
import {
  type Links,
  renderAppLinks,
  renderCar,
  renderFreshness,
  renderMessage,
  renderNothingSaved,
  renderRejected,
  renderTable,
} from './render'

export interface BlockContext {
  /** The client, or a message naming the setting that needs fixing. */
  client: () => Client | string
  links: Links
}

/** Draws a block: the saved copy first when there is one, then fresh data. */
export async function drawBlock(el: HTMLElement, source: string, context: BlockContext): Promise<void> {
  const refresh = async () => {
    await drawBlock(el, source, context)
    // Redrawing removed the button that was pressed. Move focus to its replacement
    // unless it has gone somewhere else since.
    const { activeElement, body } = el.ownerDocument
    if (activeElement === body) el.querySelector('button')?.focus({ preventScroll: true })
  }

  function draw(loaded: Loaded, updating: boolean) {
    if (loaded.cars === null) {
      if (updating || !loaded.problem) replace((body) => body.setText('Loading'))
      else replace((body) => renderNothingSaved(body, loaded.problem!, refresh))
      return
    }
    replace((body) => {
      if (loaded.problem === 'rejected') renderRejected(body)
      if (options.view === 'car') renderCar(body, loaded.cars[0], context.links)
      else renderTable(body, loaded.cars, context.links)
      renderAppLinks(body, options.view === 'car' ? loaded.cars[0].detail.vehicle.id : null, context.links)
      renderFreshness(body, loaded.readAt, loaded.problem, updating ? null : refresh)
    })
  }

  /** Builds the new content off to the side, so an error can't leave half a block. */
  function replace(build: (body: HTMLElement) => void) {
    const body = createDiv({ cls: 'car-tracker' })
    build(body)
    el.empty()
    el.appendChild(body)
  }

  let options: ReturnType<typeof parseOptions>
  try {
    options = parseOptions(source)
  } catch (error) {
    replace((body) => renderMessage(body, (error as BlockError).message, null))
    return
  }
  const client = context.client()
  if (typeof client === 'string') {
    replace((body) => renderMessage(body, `${client} Go to Settings, Car Tracker.`, refresh))
    return
  }

  try {
    draw(await loadCars(options, client.readSaved), true)
  } catch {
    // The saved copy can be from an older version. Fresh data decides what to show.
    replace((body) => body.setText('Loading'))
  }
  try {
    draw(await loadCars(options, client.read), false)
  } catch (error) {
    const text = error instanceof BlockError ? error.message : "This data can't be shown. Update the plugin."
    if (!(error instanceof BlockError)) console.error('car-tracker', error)
    replace((body) => renderMessage(body, text, refresh))
  }
}
