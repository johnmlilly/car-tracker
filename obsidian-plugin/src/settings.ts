import { type App, PluginSettingTab, Setting } from 'obsidian'
import type { VehiclesResponse } from '../../shared/api'
import type CarTrackerPlugin from './main'

export interface Settings {
  appUrl: string
  clientId: string
  /** Note to open for each vehicle id. */
  notes: Record<string, string>
}

export const DEFAULT_SETTINGS: Settings = { appUrl: '', clientId: '', notes: {} }

const PROBLEM_TEXT = {
  offline: "Can't reach car-tracker.",
  server: 'car-tracker had a problem. Try again.',
  rejected: 'car-tracker rejected the token. Check the client ID and secret.',
}

export class CarTrackerSettingTab extends PluginSettingTab {
  private readonly plugin: CarTrackerPlugin

  constructor(app: App, plugin: CarTrackerPlugin) {
    super(app, plugin)
    this.plugin = plugin
  }

  display(): void {
    const { containerEl, plugin } = this
    const { settings } = plugin
    containerEl.empty()

    new Setting(containerEl)
      .setName('App URL')
      .setDesc('Where car-tracker runs, starting with https://.')
      .addText((text) =>
        text.setValue(settings.appUrl).onChange((value) => plugin.updateSettings({ appUrl: value })),
      )
    new Setting(containerEl)
      .setName('Client ID')
      .setDesc('From the Cloudflare Access service token.')
      .addText((text) =>
        text.setValue(settings.clientId).onChange((value) => plugin.updateSettings({ clientId: value })),
      )
    new Setting(containerEl)
      .setName('Client secret')
      .setDesc('Kept in secure storage on this device. Enter it once on each device.')
      .addText((text) => {
        text.inputEl.type = 'password'
        text.inputEl.autocomplete = 'off'
        text
          .setPlaceholder(plugin.hasSecret() ? 'Saved on this device' : '')
          .onChange((value) => plugin.saveSecret(value))
      })

    const connection = new Setting(containerEl).setName('Connection')
    const notes = containerEl.createDiv()
    connection.addButton((button) => button.setButtonText('Test').onClick(() => this.connect(connection, notes)))
    void this.connect(connection, notes)
  }

  /** Reports whether the app answers, and lists its vehicles so each can have a note. */
  private async connect(connection: Setting, notes: HTMLElement) {
    const { plugin } = this
    const client = plugin.client()
    if (typeof client === 'string') {
      connection.setDesc(client)
      return
    }
    connection.setDesc('Connecting')
    const { data, problem } = await client.read<VehiclesResponse>('/api/vehicles')
    connection.setDesc(problem ? PROBLEM_TEXT[problem] : 'Connected')
    notes.empty()
    for (const { id, name } of data?.vehicles ?? []) {
      new Setting(notes)
        .setName(`Note for ${name}`)
        .setDesc('Its name in a table opens this note. Leave blank to open the app.')
        .addText((text) =>
          text
            .setValue(plugin.settings.notes[id] ?? '')
            .onChange((value) => plugin.updateSettings({ notes: { ...plugin.settings.notes, [id]: value } })),
        )
    }
  }
}
