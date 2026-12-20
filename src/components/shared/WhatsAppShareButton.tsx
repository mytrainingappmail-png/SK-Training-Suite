// "Share on WhatsApp" button: opens WhatsApp with the message ready typed; the person chooses who gets it and presses Send.
// Nothing is sent from our side and nothing is stored.

import { whatsappShareLink } from '../../utils/whatsapp';

interface Props {
  /** The message that will be typed into WhatsApp. */
  text: string;
  label?: string;
  className?: string;
}

export default function WhatsAppShareButton({ text, label = 'Share on WhatsApp', className }: Props) {
  return (
    <a
      href={whatsappShareLink(text)}
      target="_blank"
      rel="noreferrer"
      className={className ?? 'inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700'}
    >
      <span aria-hidden="true">💬</span> {label}
    </a>
  );
}
