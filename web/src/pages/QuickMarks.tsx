import { useState } from 'react';
import { bi, tr, useLang } from '../i18n';
import QuickBySubject from './QuickBySubject';
import QuickByStudent from './QuickByStudent';

/**
 * Quick entry — two forms over the same marks, because the paper arrives in
 * two shapes.
 *
 * A bundle of scripts for one subject is keyed in BY SUBJECT: pick the subject
 * once, then roll, marks, Enter, roll, marks, Enter. That is the form the
 * office lives in, and the one the school's own APEX page works this way.
 *
 * A single marksheet for one child — a late sitter, a correction, a transfer
 * in — is keyed in BY STUDENT: every subject at once, with the real GPA under
 * it before anything is saved.
 *
 * Which form is open is the only thing this file decides. Neither form knows
 * about the other.
 */

type Form = 'subject' | 'student';

export default function QuickMarks() {
  const lang = useLang();
  const [form, setForm] = useState<Form>('subject');

  return (
    <div className="wrap">
      <div className="card">
        <h1>{tr('Quick entry', lang)}</h1>
        <h2>
          {form === 'subject'
            ? bi(
                'One subject, roll after roll — the keyboard does everything',
                'একটি বিষয়, একের পর এক রোল — সব কাজ কীবোর্ডেই',
                lang,
              )
            : bi(
                'One student, every subject — with the GPA before you save',
                'একজন শিক্ষার্থী, সব বিষয় — সংরক্ষণের আগেই জিপিএ দেখুন',
                lang,
              )}
        </h2>
        <label htmlFor="qform">{bi('Form', 'ফর্ম', lang)}</label>
        <select id="qform" value={form} onChange={(e) => setForm(e.target.value as Form)}>
          <option value="subject">
            {bi('By subject — a bundle of scripts, roll after roll', 'বিষয়ভিত্তিক — খাতার বান্ডিল, রোল ধরে দ্রুত', lang)}
          </option>
          <option value="student">
            {bi('By student — one whole marksheet at once', 'শিক্ষার্থীভিত্তিক — একসাথে পুরো নম্বরপত্র', lang)}
          </option>
        </select>
      </div>

      {form === 'subject' ? <QuickBySubject /> : <QuickByStudent />}
    </div>
  );
}
