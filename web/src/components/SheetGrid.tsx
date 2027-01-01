import { useRef } from 'react';
import {
  type CellOption,
  type Cells,
  optionsWith,
  pasteInto,
  removeRow,
  setCell,
  withSpareRows,
} from '../data/gridedit';
import { bi, fmtNum, useLang } from '../i18n';

/**
 * A grid you type into, the way a spreadsheet is.
 *
 * Not a table of inputs with a table's manners. The three things people
 * actually do in a spreadsheet are here, because without them a grid is a
 * worse paste box rather than a better one:
 *
 *   * PASTE A BLOCK and it lands from the cell you are in, growing the form
 *     downwards to fit. Pasting forty names into a form showing eight rows
 *     is the normal case, not the awkward one.
 *   * RUN OUT OF ROWS and more appear, so nobody has to press "add a row"
 *     forty times or guess how many they will need.
 *   * ENTER goes DOWN, not nowhere. Tab goes across, which the browser
 *     already does. Those two are how a column of names gets typed.
 *
 * A column may be a LIST instead of a box (`options`). That is for the ones
 * with a closed set of answers -- a group, a religion, a fee arrangement --
 * where a typed spelling the app does not recognise only ever becomes a
 * refusal somebody has to read and put right. It is still a plain cell: the
 * value is a string like any other, a pasted block still lands in it, and a
 * value the list has no room for is shown rather than swallowed.
 *
 * It holds strings and knows nothing about students. What a column means is
 * the caller's business, and what the values mean is the list parser's.
 *
 * `fixedRows` turns all three of those off. A caller that has PAIRED each row
 * with a record it already holds -- "Edit multiple students" does -- cannot
 * survive a row being added or removed: removing row 3 shifts row 4 up into
 * it, and the caller would then write one child's details onto another child
 * and report success. So in that mode there is no remove button, no growing,
 * and the number of rows is exactly what the caller handed in.
 */
export type Column = {
  key: string;
  label: string;
  /** Roughly how wide, in characters, so a mobile number is not in a box for 3. */
  size?: number;
  hint?: string;
  /**
   * The few values this column takes, where it takes only a few.
   *
   * Given, the cell is a list instead of a box. A column with a closed set of
   * answers -- a group, a religion, a fee arrangement, an optional paper --
   * should not be a place to mistype one, and the refusals that a mistyped
   * one earns are refusals nobody needed to see.
   *
   * It stays a plain cell underneath: the value is still a string in `cells`,
   * a pasted block still lands in it, and a value that is in the record but
   * not in this list is still shown (see optionsWith).
   */
  options?: CellOption[];
};

export default function SheetGrid({
  columns,
  cells,
  onChange,
  disabled = false,
  fixedRows = false,
  rowLabel,
}: {
  columns: Column[];
  cells: Cells;
  onChange: (next: Cells) => void;
  disabled?: boolean;
  /** Each row belongs to a record the caller holds: never add or remove one. */
  fixedRows?: boolean;
  /**
   * What to put in the left-hand gutter instead of the row's number.
   *
   * A wide grid scrolls sideways, and a row number is no help at all once
   * the name has scrolled out of sight: the office would be typing a fee
   * privilege against "row 7". Give this and the gutter says WHO, and is
   * pinned so it stays put while the rest of the row scrolls under it.
   */
  rowLabel?: (row: number) => string;
}) {
  const lang = useLang();
  /** Grow the form, unless every row is somebody's record. */
  const grown = (next: Cells) => (fixedRows ? next : withSpareRows(next));
  const boxes = useRef<(HTMLInputElement | HTMLSelectElement | null)[][]>([]);

  const focus = (row: number, col: number) => {
    const el = boxes.current[row]?.[col];
    if (!el) return;
    el.focus();
    // A list has nothing to select, and asking it to would throw.
    if (el instanceof HTMLInputElement) el.select();
  };

  function onKeyDown(e: React.KeyboardEvent, row: number, col: number, isList = false) {
    // Enter goes down a row, the way it does in a spreadsheet, because a
    // column of names is typed down and not across.
    if (e.key === 'Enter') {
      e.preventDefault();
      const next = grown(cells);
      if (next !== cells) onChange(next);
      setTimeout(() => focus(row + 1, col), 0);
      return;
    }
    // The arrows move between rows in a box -- but in a LIST they are how a
    // value is picked without a mouse. Taking them there would leave the
    // keyboard with no way to answer the column at all.
    if (isList) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); focus(row + 1, col); }
    if (e.key === 'ArrowUp') { e.preventDefault(); focus(row - 1, col); }
  }

  function onPaste(e: React.ClipboardEvent, row: number, col: number) {
    const text = e.clipboardData.getData('text/plain');
    if (!text.includes('\t') && !text.includes('\n')) return;  // ordinary typing
    e.preventDefault();
    onChange(grown(pasteInto(cells, row, col, text)));
  }

  return (
    <div className="scroll-x">
      <table className={`grid sheet${rowLabel ? ' pinned' : ''}`}>
        <thead>
          <tr>
            <th style={{ width: rowLabel ? 132 : 34 }} aria-label={bi('row', 'সারি', lang)} />
            {columns.map((c) => (
              <th key={c.key} title={c.hint}>{c.label}</th>
            ))}
            {!fixedRows && <th style={{ width: 34 }} aria-label={bi('remove', 'মুছুন', lang)} />}
          </tr>
        </thead>
        <tbody>
          {cells.map((row, r) => (
            // eslint-disable-next-line react/no-array-index-key
            <tr key={r}>
              <td className="muted small" title={rowLabel ? rowLabel(r) : undefined}>
                {rowLabel ? rowLabel(r) : r + 1}
              </td>
              {columns.map((c, i) => {
                const hold = (el: HTMLInputElement | HTMLSelectElement | null) => {
                  boxes.current[r] = boxes.current[r] ?? [];
                  boxes.current[r][i] = el;
                };
                // `size` alone does nothing here: the stylesheet gives every
                // box width:100%, so the columns share the table evenly and a
                // name ends up in a box for ten characters while "Sex" gets
                // the same. A minimum width puts the column back in charge
                // and lets the table outgrow its container, which is what the
                // scroll wrapper is for.
                const wide = { minWidth: `${(c.size ?? 10) * 0.62}em` };
                const name = `${c.label}, row ${r + 1}`;
                // Typing in the last row makes another, so the form never
                // runs out underneath somebody.
                const put = (value: string) => onChange(grown(setCell(cells, r, i, value)));

                return (
                  <td key={c.key}>
                    {c.options ? (
                      <select
                        ref={hold}
                        value={row[i] ?? ''}
                        disabled={disabled}
                        style={wide}
                        aria-label={name}
                        onChange={(e) => put(e.target.value)}
                        onKeyDown={(e) => onKeyDown(e, r, i, true)}
                      >
                        {/* Blank is a real answer: it is how a detail typed
                            against the wrong child is taken off again. */}
                        <option value="">—</option>
                        {optionsWith(c.options, row[i] ?? '').map((o) => (
                          <option key={o.value} value={o.value}>{o.label}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        ref={hold}
                        value={row[i] ?? ''}
                        disabled={disabled}
                        size={c.size ?? 10}
                        style={wide}
                        aria-label={name}
                        onChange={(e) => put(e.target.value)}
                        onKeyDown={(e) => onKeyDown(e, r, i)}
                        onPaste={(e) => onPaste(e, r, i)}
                      />
                    )}
                  </td>
                );
              })}
              {!fixedRows && (
                <td>
                  <button
                    type="button"
                    className="link"
                    disabled={disabled}
                    aria-label={bi(`Remove row ${r + 1}`, `${fmtNum(r + 1, lang)} নং সারি মুছুন`, lang)}
                    onClick={() => onChange(withSpareRows(removeRow(cells, r)))}
                  >
                    ×
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
