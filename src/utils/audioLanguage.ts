// A recording that has a Hinglish version too (the figure carries data-audio-hi) gets a small English | Hinglish switch on
// the reader's screen. It follows the reader's own English / Hinglish choice for the page to begin with; pressing a button
// changes just that player. The English file stays in the page itself, so anything that does not run this still plays it.

type Lang = 'en' | 'hinglish';

function choose(fig: HTMLElement, lang: Lang) {
  const audio = fig.querySelector('audio');
  const hi = fig.getAttribute('data-audio-hi');
  const en = fig.getAttribute('data-audio-en');
  if (!audio || !hi || !en) return;
  const want = lang === 'hinglish' ? hi : en;
  if (!/^https?:\/\//i.test(want) && !want.startsWith('/')) return;
  if (audio.getAttribute('src') !== want) {
    audio.pause();
    audio.setAttribute('src', want);
    audio.load();
  }
  fig.querySelectorAll<HTMLButtonElement>('.audio-lang button').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.l === 'hi') === (lang === 'hinglish'))));
}

/** Readers only listen and watch: the player's Download item and the right-click "Save as" are switched off for every
 * audio / video on the page (the page's own HTML cannot carry these settings, so they are set here). */
export function lockMedia(root: HTMLElement) {
  root.querySelectorAll<HTMLMediaElement>('audio, video').forEach((m) => {
    if (m.getAttribute('controlslist')?.includes('nodownload')) return;
    m.setAttribute('controlsList', 'nodownload');
    m.addEventListener('contextmenu', (e) => e.preventDefault());
  });
}

/** Adds the switch to every two-language recording under root (safe to call again) and sets it to `lang`. */
export function enhanceAudioLanguage(root: HTMLElement, lang: Lang) {
  lockMedia(root);
  root.querySelectorAll<HTMLElement>('figure[data-audio][data-audio-hi]').forEach((fig) => {
    const audio = fig.querySelector('audio');
    if (!audio || !fig.getAttribute('data-audio-hi')) return;
    if (!fig.querySelector('.audio-lang')) {
      fig.setAttribute('data-audio-en', audio.getAttribute('src') ?? '');
      const bar = document.createElement('div');
      bar.className = 'audio-lang';
      bar.setAttribute('data-html2canvas-ignore', 'true'); // not part of a PDF made from the page
      bar.setAttribute('role', 'group');
      bar.setAttribute('aria-label', 'Audio language');
      for (const [l, label] of [['en', 'English'], ['hi', 'Hinglish']] as const) {
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.l = l;
        b.textContent = label;
        b.addEventListener('click', () => choose(fig, l === 'hi' ? 'hinglish' : 'en'));
        bar.appendChild(b);
      }
      audio.before(bar);
    }
    // set the player to the reader's page language once; later calls (the page redraws often) leave their own choice alone
    if (fig.getAttribute('data-audio-lang') !== lang) {
      fig.setAttribute('data-audio-lang', lang);
      choose(fig, lang);
    }
  });
}
