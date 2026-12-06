import QRCode from 'qrcode';
import { Fragment, useEffect, useState } from 'react';
import { type SchoolSettings, type StaffRow, getSettings, listStaff } from '../data/admin';
import { staffCardCode } from '../data/documents';
import { PER_SHEET, chunk, mirrored } from '../data/idcards';
import { getStaffPhotos } from '../data/photos';

/**
 * Printable STAFF ID cards — the same CR80 portrait card as a student's,
 * 54 x 86 mm, printed the same two ways, laid out by the same code.
 *
 * It is the same card on purpose. Sharing the sheet arithmetic in idcards.ts
 * means the mirroring that makes a duplex print land each back behind its own
 * front is proved once, by the tests that already exist, rather than written
 * out a second time and quietly got wrong for staff only. The colour differs,
 * so a drawer of staff cards is not mistaken for a drawer of children's, and
 * that is the whole of the difference.
 *
 * WHAT THE QR IS, AND IS NOT. It carries SMS-STF-<staffId>, which IDENTIFIES
 * the holder. It is not an attendance code: this app has no staff attendance,
 * and the gate scanner parses SMS-STU-<digits> only, so a staff card waved at
 * the gate is refused rather than marking some child with that number present.
 * That refusal is deliberate and there is a test for it. Nothing on the card
 * says "scan at the gate" for the same reason — a card must not promise
 * something no scanner does.
 */

type Who = 'ALL' | 'TEACHING' | 'NON_TEACHING';

const WHO: Record<Who, string> = {
  ALL: 'Everyone on the staff',
  TEACHING: 'Teaching staff only',
  NON_TEACHING: 'Non-teaching staff only',
};

export default function StaffCards() {
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [faces, setFaces] = useState<Record<string, string>>({});
  const [school, setSchool] = useState<SchoolSettings | null>(null);
  const [who, setWho] = useState<Who>('ALL');
  const [layout, setLayout] = useState<'sheets' | 'pairs'>('sheets');
  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const [people, settings] = await Promise.all([listStaff(), getSettings()]);
        if (!live) return;
        setSchool(settings);

        // Somebody who has LEFT keeps their record -- the salary register
        // points at it -- but printing them a card would be absurd.
        const here = people.filter((p) => p.staffStatus !== 'LEFT');
        setStaff(here);

        const pairs = await Promise.all(here.map(async (p) => [
          p.staffId,
          await QRCode.toDataURL(staffCardCode(p.staffId), { margin: 0, width: 360 }),
        ] as const));
        if (live) setCodes(Object.fromEntries(pairs));

        // After the codes, and never holding the sheet up: a staffroom where
        // half have had their picture taken should still print, the rest with
        // an empty box to fill in before lamination.
        getStaffPhotos(here.map((p) => p.staffId))
          .then((got) => { if (live) setFaces(got); })
          .catch(() => {});

        setProblem('');
      } catch {
        if (live) {
          setProblem('Could not read the staff list. Only an administrator or the office '
                     + 'may print these.');
        }
      } finally {
        if (live) setBusy(false);
      }
    })();
    return () => { live = false; };
  }, []);

  const shown = staff.filter((p) => (who === 'ALL' ? true : (p.staffType ?? '') === who));

  // ---------------------------------------------------------------- a card

  const front = (p: StaffRow | null, key: string) => {
    if (!p) return <div className="idc-card blank" key={key} />;
    return (
      <div className="idc-card" key={key}>
        <div className="idc-head">
          <b>{school?.instituteName ?? 'School'}</b>
          <span>
            {school?.eiin ? `EIIN ${school.eiin}` : 'Staff identity card'}
            {school?.sessionLabel ? ` · ${school.sessionLabel}` : ''}
          </span>
        </div>

        <div className="idc-body">
          {faces[p.staffId]
            ? <img className="idc-photo" src={faces[p.staffId]} alt="" />
            : <div className="idc-photo">PHOTO</div>}
          <div className="idc-name">{p.fullName}</div>
          {p.designation && <div className="idc-role">{p.designation}</div>}

          <div className="idc-rows">
            {p.indexNo && <div><i>Index</i><b>{p.indexNo}</b></div>}
            {p.subjectName && <div><i>Subject</i><b>{p.subjectName}</b></div>}
            {p.mobileNo && <div><i>Mobile</i><b>{p.mobileNo}</b></div>}
            {p.joinDate && <div><i>Joined</i><b>{p.joinDate}</b></div>}
            {p.bloodGroup && <div><i>Blood</i><b>{p.bloodGroup}</b></div>}
          </div>
        </div>

        <div className="idc-foot">{staffCardCode(p.staffId)}</div>
      </div>
    );
  };

  const back = (p: StaffRow | null, key: string) => {
    if (!p) return <div className="idc-card blank" key={key} />;
    return (
      <div className="idc-card" key={key}>
        <div className="idc-back-top">{school?.instituteName ?? 'School'}</div>

        <div className="idc-body" style={{ paddingTop: 0 }}>
          {codes[p.staffId] && (
            <img className="idc-qr" src={codes[p.staffId]} alt={staffCardCode(p.staffId)} />
          )}
          <div className="idc-code">{staffCardCode(p.staffId)}</div>

          <div className="idc-note">
            <strong>Staff identity card</strong>
            {p.staffStatus === 'ON_LEAVE' && <><br />On leave</>}
            {p.mobileNo && <><br />Mobile: {p.mobileNo}</>}
            {school?.address && <><br />{school.address}</>}
            <br />If found, please return it to the school office.
          </div>

          <div className="idc-sign">
            <i />
            <span>{school?.headTeacher ?? 'Head teacher'}</span>
          </div>
        </div>
      </div>
    );
  };

  const sheets = chunk(shown, PER_SHEET);

  return (
    <div className="wrap idc-wrap staff">
      <div className="card no-print">
        <h1>Staff ID cards</h1>
        <h2>{WHO[who]} · 54 × 86 mm, portrait</h2>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 200px' }}>
            <label htmlFor="who">Who</label>
            <select id="who" value={who} onChange={(e) => setWho(e.target.value as Who)}>
              {Object.entries(WHO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div style={{ flex: '1 1 240px' }}>
            <label htmlFor="lay">Put on paper as</label>
            <select id="lay" value={layout}
                    onChange={(e) => setLayout(e.target.value as 'sheets' | 'pairs')}>
              <option value="sheets">Sheets — 9 a page, backs on the next page</option>
              <option value="pairs">Pairs — front beside back, 3 a page</option>
            </select>
          </div>
        </div>

        <button onClick={() => window.print()} disabled={busy || !shown.length}>
          Print {shown.length} card{shown.length === 1 ? '' : 's'}
          {shown.length > 0 && layout === 'sheets' && ` · ${sheets.length * 2} pages`}
        </button>

        <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 0 }}>
          {layout === 'sheets'
            ? 'Nine to a page, the backs on the page after. Print double-sided, flipping on '
              + 'the LONG edge — the backs are mirrored to suit that — or print single-sided '
              + 'and glue each pair back to back before laminating.'
            : 'One person to a row, front beside back: cut both out, glue them back to back '
              + 'and laminate. Three to a page.'}
          {' '}Keep the printer at A4 and <strong>100% scale</strong> — "fit to page" shrinks
          the cards and they stop fitting a lanyard holder.
        </p>
        <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 0 }}>
          The QR carries <code>SMS-STF-&lt;staff number&gt;</code>, which <strong>identifies
          the holder</strong>. It is not an attendance code: the gate scanner reads student
          cards only, so a staff card waved at it is refused rather than marking a child
          present. Anyone who has left is left out; whoever has a photograph on their record
          gets it printed, the rest get an empty box.
        </p>
        {problem && <div className="err">{problem}</div>}
      </div>

      {busy && <div className="card no-print"><p>Working…</p></div>}

      {!busy && shown.length === 0 && (
        <div className="card no-print">
          <p style={{ color: 'var(--muted)', margin: 0 }}>
            {staff.length === 0
              ? 'No staff records yet. Add them under Setup → Staff.'
              : 'Nobody on the staff matches that.'}
          </p>
        </div>
      )}

      {layout === 'sheets'
        ? sheets.map((sheet, i) => (
          <Fragment key={i}>
            <section className="idc-sheet">
              {sheet.map((p) => front(p, `f-${p.staffId}`))}
            </section>
            <section className="idc-sheet">
              {mirrored(sheet).map((p, j) => back(p, p ? `b-${p.staffId}` : `b-pad-${i}-${j}`))}
            </section>
          </Fragment>
        ))
        : shown.map((p) => (
          <div className="idc-pair" key={p.staffId}>
            {front(p, `f-${p.staffId}`)}
            {back(p, `b-${p.staffId}`)}
          </div>
        ))}
    </div>
  );
}
