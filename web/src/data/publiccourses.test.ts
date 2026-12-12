import { describe, expect, it } from 'vitest';
import {
  daysInWords,
  faultInSignup,
  normalisePhone,
  PHONE_RE,
  signupId,
} from './publiccourses';

const ok = {
  name: 'A Student', phone: '01712345678', email: '',
  courseId: 'grammar', note: '',
};

describe('a mobile number', () => {
  it('takes the forms people actually type', () => {
    expect(normalisePhone('01712345678')).toBe('01712345678');
    expect(normalisePhone('01712-345678')).toBe('01712345678');
    expect(normalisePhone('017 1234 5678')).toBe('01712345678');
    expect(normalisePhone('+8801712345678')).toBe('01712345678');
    expect(normalisePhone('8801712345678')).toBe('01712345678');
    expect(normalisePhone('1712345678')).toBe('01712345678');
  });

  it('accepts every operator prefix and refuses what is not one', () => {
    for (const d of ['3', '4', '5', '6', '7', '8', '9']) {
      expect(PHONE_RE.test(`01${d}12345678`)).toBe(true);
    }
    expect(PHONE_RE.test('01212345678')).toBe(false);   // not an operator
    expect(PHONE_RE.test('0171234567')).toBe(false);    // ten digits
    expect(PHONE_RE.test('017123456789')).toBe(false);  // twelve
    expect(PHONE_RE.test('')).toBe(false);
  });
});

describe('the address of a request', () => {
  // The rules check this exact derivation. If this changes and they do not,
  // every signup on the site starts being refused.
  it('is the normalised number and the course, joined', () => {
    expect(signupId('01712-345678', 'grammar')).toBe('01712345678_grammar');
    expect(signupId('+8801712345678', 'grammar')).toBe('01712345678_grammar');
  });

  it('gives one address per course, so two courses are two requests', () => {
    expect(signupId('01712345678', 'grammar'))
      .not.toBe(signupId('01712345678', 'academic'));
  });
});

describe('what the form refuses before the database has to', () => {
  it('passes a filled-in request', () => {
    expect(faultInSignup(ok)).toBe('');
  });

  it('wants a name', () => {
    expect(faultInSignup({ ...ok, name: '  ' })).toContain('your name');
  });

  it('wants a name that fits', () => {
    expect(faultInSignup({ ...ok, name: 'x'.repeat(81) })).toContain('too long');
  });

  it('wants a real mobile number', () => {
    expect(faultInSignup({ ...ok, phone: '12345' })).toContain('mobile number');
  });

  it('wants a course', () => {
    expect(faultInSignup({ ...ok, courseId: '' })).toContain('choose a course');
  });

  it('lets the email be blank but not be nonsense', () => {
    expect(faultInSignup({ ...ok, email: '' })).toBe('');
    expect(faultInSignup({ ...ok, email: 'a@b.test' })).toBe('');
    expect(faultInSignup({ ...ok, email: 'not-an-address' })).toContain('email');
  });

  it('keeps the note inside what the rules allow', () => {
    expect(faultInSignup({ ...ok, note: 'x'.repeat(300) })).toBe('');
    expect(faultInSignup({ ...ok, note: 'x'.repeat(301) })).toContain('300');
  });
});

describe('a batch schedule in words', () => {
  it('collapses a run into "Sun to Thu"', () => {
    expect(daysInWords(['SUN', 'MON', 'TUE', 'WED', 'THU'])).toBe('Sun to Thu');
  });

  it('lists days that do not run together', () => {
    expect(daysInWords(['SAT', 'MON', 'WED'])).toBe('Mon, Wed, Sat');
  });

  it('puts them in week order however they were stored', () => {
    expect(daysInWords(['THU', 'SUN', 'TUE'])).toBe('Sun, Tue, Thu');
  });

  it('does not say "to" for just two days', () => {
    expect(daysInWords(['SUN', 'MON'])).toBe('Sun, Mon');
  });

  it('handles one day and none', () => {
    expect(daysInWords(['FRI'])).toBe('Fri');
    expect(daysInWords([])).toBe('');
  });
});
