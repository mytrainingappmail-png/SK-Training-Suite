// Icons for the writing boxes. The icon is simply the first sign of the box's name ("🏆 Winning line"), so it travels
// with the page like the name does and needs nothing extra to be stored.

export const BOX_ICONS: [group: string, icons: string[]][] = [
  ['Winning', ['🏆', '🥇', '🥈', '🥉', '🏅', '🎖️', '👑', '⭐', '🌟', '🎉', '💪', '🚀']],
  ['Safety', ['🛡️', '🔒', '✅', '☑️', '⚠️', '🚫', '❌', '⛔', '🔔', '🆘']],
  ['Steps', ['👣', '🪜', '1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '➡️', '🔁', '🧭', '🗺️', '🏁']],
  ['Learning', ['💡', '🧠', '🔑', '📌', '📝', '📖', '📣', '💬', '❓', '❗', '🔍', '🎓']],
  ['Business', ['🎯', '📈', '📊', '💰', '💼', '🤝', '📞', '🏠', '🏢', '📅', '⏰', '🔥', '❤️', '👍']],
];

const LEADING = /^((?:\p{Extended_Pictographic}|[0-9#*]\uFE0F?\u20E3)(?:\uFE0F|\p{Emoji_Modifier}|\u200D\p{Extended_Pictographic})*)\s*/u;

export function splitIcon(label: string): { icon: string; name: string } {
  const found = label.match(LEADING);
  return found ? { icon: found[1], name: label.slice(found[0].length) } : { icon: '', name: label };
}

/** The name with this icon in front ('' = with no icon). */
export function withIcon(label: string, icon: string): string {
  const { name } = splitIcon(label);
  return icon ? `${icon} ${name}` : name;
}
