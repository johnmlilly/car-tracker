import app from './index'
import { runReminders } from './reminders'

/** Worker entry: the API plus the daily reminder run. */
export default {
  fetch: app.fetch,
  scheduled: (controller, env) => runReminders(env, new Date(controller.scheduledTime)),
} satisfies ExportedHandler<Env>
