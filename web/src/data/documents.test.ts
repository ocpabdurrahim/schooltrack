import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import QRCode from 'qrcode';
import { describe, expect, it } from 'vitest';
import {
  cardCode,
  classLabelFor,
  conductLabelFor,
  staffCardCode,
  typeLabel,
} from './documents';
import { parseCode } from './attendance';

/**
 * THE ID CARD MUST SCAN.
 *
 * The card's QR is generated from the student number, and the gate scanner
 * parses it back. Those are two different pieces of code in two different
 * screens, and nothing else checks that they agree — so this test encodes a
 * card the way IdCards.tsx does, decodes it with an INDEPENDENT decoder (the
 * generator must not be allowed to mark its own homework), and feeds the
 * result through the scanner's own parser.
 *
 * A printed card that will not scan is discovered at the gate, with a queue
 * behind it, which is the worst possible moment.
 */
async function decode(text: string): Promise<string | null> {
  const buffer = await QRCode.toBuffer(text, { margin: 0, width: 220 });
  const png = PNG.sync.read(buffer);
  const code = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  return code ? code.data : null;
}

describe('ID card QR', () => {
  it('decodes back to the card code', async () => {
    for (const studentId of ['76', '94', '1', '1234']) {
      const text = cardCode(studentId);
      expect(await decode(text)).toBe(text);
    }
  });

  it('decodes to something the gate scanner accepts', async () => {
    const decoded = await decode(cardCode('76'));
    expect(decoded).not.toBeNull();
    expect(parseCode(decoded as string)).toBe('76');
  });

  it('survives a long student number', async () => {
    const text = cardCode('999999');
    expect(await decode(text)).toBe(text);
    expect(parseCode(text)).toBe('999999');
  });
});

/**
 * THE STAFF CARD MUST SCAN, AND MUST NOT SCAN AS A CHILD.
 *
 * The second half matters more than the first. A staff card carries a number
 * from the SAME counter range as the students' -- staff 7 and student 7 both
 * exist -- so if the gate scanner ever accepted SMS-STF-7, or fell through to
 * its bare-number rule and read the 7, it would mark a child present every
 * time a teacher walked past the gate. Nothing on screen would show it. The
 * register would simply be wrong.
 */
describe('staff ID card QR', () => {
  it('decodes back to the staff card code', async () => {
    for (const staffId of ['1', '7', '21', '1234']) {
      const text = staffCardCode(staffId);
      expect(await decode(text)).toBe(text);
    }
  });

  it('is a different code from a student card with the same number', () => {
    expect(staffCardCode('7')).not.toBe(cardCode('7'));
  });

  it('is REFUSED by the gate scanner rather than marking a child present', async () => {
    const decoded = await decode(staffCardCode('7'));
    expect(decoded).toBe('SMS-STF-7');
    // null = "that is not a student card", which is what the gate shows
    expect(parseCode(decoded as string)).toBeNull();
  });

  it('is refused whatever the number, including one a student really has', () => {
    for (const staffId of ['1', '7', '21', '76', '999999']) {
      expect(parseCode(staffCardCode(staffId))).toBeNull();
    }
  });

  it('is refused in lower case too, since the parser folds case first', () => {
    expect(parseCode('sms-stf-7')).toBeNull();
  });
});

describe('bilingual certificates', () => {
  it('translates certificate types, conducts, and class labels cleanly into Bangla', () => {
    expect(typeLabel('TESTIMONIAL', 'en')).toBe('Testimonial');
    expect(typeLabel('TESTIMONIAL', 'bn')).toBe('প্রশংসাপত্র');
    expect(typeLabel('TRANSFER', 'bn')).toBe('ছাড়পত্র');
    expect(typeLabel('CHARACTER', 'bn')).toBe('চারিত্রিক সনদপত্র');

    expect(conductLabelFor('Excellent', 'bn')).toBe('অতি উত্তম');
    expect(conductLabelFor('Very good', 'bn')).toBe('উত্তম');
    expect(conductLabelFor('Good', 'bn')).toBe('ভালো');
    expect(conductLabelFor('Satisfactory', 'bn')).toBe('সন্তোষজনক');

    expect(classLabelFor('Class 8 - A', 'bn')).toBe('৮ম শ্রেণি - A');
    expect(classLabelFor('Class 8 - A', 'en')).toBe('Class 8 - A');
    expect(classLabelFor('Class 8 - ', 'en')).toBe('Class 8');
    expect(classLabelFor('Class 8 - ', 'bn')).toBe('৮ম শ্রেণি');
    expect(classLabelFor('Class 8', 'en')).toBe('Class 8');
    expect(classLabelFor('Class 8', 'bn')).toBe('৮ম শ্রেণি');
    const noSectionClasses = [{ className: 'Class 8', section: '' }];
    expect(classLabelFor('Class 8 - A', 'en', noSectionClasses, true)).toBe('Class 8');
    expect(classLabelFor('Class 8 - A', 'bn', noSectionClasses, true)).toBe('৮ম শ্রেণি');
    const withSectionClasses = [{ className: 'Class 8', section: 'A' }];
    expect(classLabelFor('Class 8 - A', 'en', withSectionClasses, true)).toBe('Class 8 - A');
  });
});
