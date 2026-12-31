import { Keymap, Plugin, requestUrl } from 'obsidian'
import { drawBlock } from './block'
import { checkConnection, type Client, createClient } from './client'
import { CarTrackerSettingTab, DEFAULT_SETTINGS, type Settings } from './settings'

const SECRET_ID = 'car-tracker-client-secret'

export default class CarTrackerPlugin extends Plugin {
  settings: Settings = DEFAULT_SETTINGS
  private current: Client | null = null

  async onload() {
    this.settings = { ...DEFAULT_SETTINGS, ...((await this.loadData()) as Partial<Settings> | null) }
    this.addSettingTab(new CarTrackerSettingTab(this.app, this))
    this.registerMarkdownCodeBlockProcessor('car-tracker', (source, el, { sourcePath }) => {
      // Not returned, so a slow connection can't hold up the rest of the note.
      void drawBlock(el, source, {
        client: () => this.client(),
        links: {
          app: (path) => new URL(this.settings.appUrl).origin + path,
          note: (vehicleId) => this.noteOpener(vehicleId, sourcePath),
        },
      })
    })
  }

  async updateSettings(change: Partial<Settings>) {
    this.settings = { ...this.settings, ...change }
    this.current = null
    await this.saveData(this.settings)
  }

  hasSecret(): boolean {
    return Boolean(this.app.secretStorage.getSecret(SECRET_ID))
  }

  saveSecret(value: string) {
    this.app.secretStorage.setSecret(SECRET_ID, value.trim())
    this.current = null
  }

  /** One client for every block, so they share requests; a message when a setting needs fixing. */
  client(): Client | string {
    if (this.current) return this.current
    const connection = checkConnection({
      ...this.settings,
      clientSecret: this.app.secretStorage.getSecret(SECRET_ID),
    })
    if (typeof connection === 'string') return connection
    this.current = createClient(connection, {
      request: async (url, headers) => {
        const { status, text } = await requestUrl({ url, headers, throw: false })
        return { status, text }
      },
      storage: {
        load: (key) => this.app.loadLocalStorage(key),
        save: (key, value) => this.app.saveLocalStorage(key, value),
      },
    })
    return this.current
  }

  private noteOpener(vehicleId: number, sourcePath: string) {
    const note = this.settings.notes[vehicleId]?.trim()
    // Obsidian creates a note that doesn't exist, so only link to one that does.
    if (!note || !this.app.metadataCache.getFirstLinkpathDest(note, sourcePath)) return null
    return (event: MouseEvent) =>
      void this.app.workspace.openLinkText(note, sourcePath, Keymap.isModEvent(event))
  }
}
