import { describe, expect, it } from 'vitest';
import { NAME_MAX, NOTE_MAX, faultInRequest } from './joinrequests';

describe('what makes a request worth sending', () => {
  it('accepts a name and a few words', () => {
    expect(faultInRequest({ name: 'Assaduzzaman', note: 'English, Class 9' })).toBe('');
  });

  it('accepts no note at all -- the name is the part that matters', () => {
    expect(faultInRequest({ name: 'Assaduzzaman', note: '' })).toBe('');
  });

  it('refuses a missing name, because the admin would see only an address', () => {
    expect(faultInRequest({ name: '', note: 'English' })).not.toBe('');
    expect(faultInRequest({ name: '   ', note: 'English' })).not.toBe('');
  });

  it('refuses what the rules would refuse, rather than letting the server say no', () => {
    expect(faultInRequest({ name: 'x'.repeat(NAME_MAX + 1), note: '' })).not.toBe('');
    expect(faultInRequest({ name: 'Fine', note: 'y'.repeat(NOTE_MAX + 1) })).not.toBe('');
  });

  it('allows exactly the limit, not one less', () => {
    expect(faultInRequest({ name: 'x'.repeat(NAME_MAX), note: 'y'.repeat(NOTE_MAX) })).toBe('');
  });

  it('measures the TRIMMED text, so spaces cannot push it over', () => {
    expect(faultInRequest({ name: ` ${'x'.repeat(NAME_MAX)} `, note: '' })).toBe('');
  });
});
