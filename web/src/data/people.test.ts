import { describe, expect, it } from 'vitest';
import { validateRollInSection } from './people';

describe('validateRollInSection', () => {
  const existing = [
    { studentId: 's1', rollNo: 1, fullName: 'Ayesha', status: 'A' as const },
    { studentId: 's2', rollNo: 2, fullName: 'Rakib', status: 'A' as const },
    { studentId: 's3', rollNo: 3, fullName: 'Left Student', status: 'I' as const },
  ];

  it('rejects missing, zero, negative, or non-integer rolls', () => {
    expect(validateRollInSection(0, existing)).toContain('1 or greater');
    expect(validateRollInSection(-2, existing)).toContain('1 or greater');
    expect(validateRollInSection(1.5, existing)).toContain('1 or greater');
  });

  it('rejects a roll already held by another active student in the section', () => {
    expect(validateRollInSection(2, existing)).toContain('Rakib');
    expect(validateRollInSection(2, existing, 's1')).toContain('Rakib');
  });

  it('allows keeping the student own roll when editing or reusing an inactive student roll', () => {
    expect(validateRollInSection(2, existing, 's2')).toBe('');
    expect(validateRollInSection(3, existing)).toBe('');
    expect(validateRollInSection(4, existing)).toBe('');
  });
});
