import { useSyncExternalStore } from 'react';
import { playSuccess, setSoundOn, soundOn, watchSound } from '../data/play';
import { bi, useLang } from '../i18n';

/**
 * The device's sound setting, and the one button that changes it.
 *
 * It lives in the bar across the top rather than on the screens that make the
 * noise, because of WHO needs it. The bell belongs to the gate, and the gate
 * screen has its own labelled row for it; the buzz belongs to mark entry, and
 * a subject teacher keying in marks may never open the gate screen in their
 * life. A preference held per device, governing every sound the app makes,
 * belongs where every screen can reach it -- the same reason Sign out is
 * there and not on each page.
 *
 * Deliberately NOT a tick box here: the bar is cramped, and a speaker that
 * shows a slash when it is off reads at a glance in a way a tick does not.
 * The gate keeps its tick box, which is why both have to stay in step --
 * see watchSound() in data/play.ts.
 */

/** Whether sound is on, re-read wherever it is shown when it changes. */
export function useSoundOn(): boolean {
  // getSnapshot must return a stable value; this one is a boolean, so it is.
  return useSyncExternalStore(watchSound, soundOn);
}

export default function SoundSwitch() {
  const lang = useLang();
  const on = useSoundOn();
  return (
    <button
      type="button"
      className={`nav-sound${on ? ' on' : ''}`}
      aria-pressed={on}
      aria-label={on ? bi('Sound on', 'শব্দ চালু', lang) : bi('Sound off', 'শব্দ বন্ধ', lang)}
      title={on
        ? bi('Sound is on. Press to silence this device.', 'শব্দ চালু আছে। এই ডিভাইসটি নীরব করতে চাপুন।', lang)
        : bi('Sound is off. Press to turn it on.', 'শব্দ বন্ধ আছে। চালু করতে চাপুন।', lang)}
      onClick={() => {
        setSoundOn(!on);
        // So the choice is heard and not merely read. Only going ON makes a
        // noise, for the obvious reason.
        if (!on) playSuccess();
      }}
    >
      <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor"
           strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M11 5 6 9H3v6h3l5 4z" />
        {on
          ? <><path d="M15.5 8.5a5 5 0 0 1 0 7" /><path d="M18.5 5.5a9 9 0 0 1 0 13" /></>
          : <><path d="m16 9 5 6" /><path d="m21 9-5 6" /></>}
      </svg>
    </button>
  );
}
