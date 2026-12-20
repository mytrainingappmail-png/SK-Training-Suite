// WhatsApp "click to chat" links. The message opens ready-typed in WhatsApp; the person presses Send themselves.

const CODE_KEY = 'wa-country-code';

/** Country code put in front of a local number; the admin can change it, and the choice is remembered on this device. */
export function readCountryCode(): string {
  try { return localStorage.getItem(CODE_KEY) ?? '91'; } catch { return '91'; }
}
export function saveCountryCode(code: string) {
  try { localStorage.setItem(CODE_KEY, code); } catch { /* not remembered */ }
}

/** The number as WhatsApp wants it, or null when what is stored is not a usable phone number. */
export function whatsappNumber(mobile: string | null | undefined, countryCode: string): string | null {
  const raw = (mobile ?? '').trim();
  let digits = raw.replace(/\D/g, '').replace(/^00/, '');
  if (!raw.startsWith('+')) {
    digits = digits.replace(/^0+/, '');
    if (digits.length === 10) digits = countryCode.replace(/\D/g, '') + digits;
  }
  return digits.length >= 11 && digits.length <= 15 ? digits : null;
}

export function whatsappLink(number: string | null, text: string): string {
  return `https://wa.me/${number ?? ''}?text=${encodeURIComponent(text)}`;
}

/** One message for one person, naming all the tests they still have to finish. */
export function reminderText(firstName: string, message: string, tests: string[]): string {
  const names = tests.length === 1 ? tests[0] : tests.join(', ');
  return `Hi ${firstName},\n\n${message.split('{test}').join(names)}`;
}

/** "Share on WhatsApp": opens WhatsApp's own contact picker with the message ready typed (no number needed). */
export function whatsappShareLink(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
