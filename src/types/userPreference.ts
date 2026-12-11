// A per-person setting that is stored on the server (table user_preferences) so it follows the person to any device.

export interface PreferenceDefinition<T> {
  /** Row key in user_preferences. */
  key: string;
  /** localStorage key for the same-browser copy (also where older versions of the app kept this setting). */
  localKey: string;
  /** Turns stored JSON back into the value, or null when it is not in the expected shape. */
  parse: (raw: unknown) => T | null;
}

export interface ReminderWording {
  title: string;
  message: string;
}
