import { describe, expect, it } from 'vitest';
import {
  STUDENT_STATUSES,
  isFeeEligibleStudent,
  legacyStatusFor,
  normalStudentStatus,
  parseStudentStatus,
} from './studentstatus';

describe('studentstatus', () => {
  it('defines canonical statuses and maps parsed inputs', () => {
    expect(STUDENT_STATUSES).toEqual(['Running', 'Irregular', 'Left on TC']);
    expect(parseStudentStatus('running')).toBe('Running');
    expect(parseStudentStatus('active')).toBe('Running');
    expect(parseStudentStatus('irregular')).toBe('Irregular');
    expect(parseStudentStatus('Left on TC')).toBe('Left on TC');
    expect(parseStudentStatus('tc')).toBe('Left on TC');
    expect(parseStudentStatus('left')).toBe('Left on TC');
    expect(parseStudentStatus('unknown')).toBe('');
  });

  it('reads legacy A/I records and studentStatus fields cleanly', () => {
    expect(normalStudentStatus({ status: 'A' })).toBe('Running');
    expect(normalStudentStatus({ status: 'I' })).toBe('Left on TC');
    expect(normalStudentStatus({ status: 'A', studentStatus: 'Irregular' })).toBe('Irregular');
    expect(normalStudentStatus({ status: 'I', studentStatus: 'Left on TC' })).toBe('Left on TC');
    expect(legacyStatusFor('Running')).toBe('A');
    expect(legacyStatusFor('Irregular')).toBe('A');
    expect(legacyStatusFor('Left on TC')).toBe('I');
  });

  it('counts only Running students in fee collection', () => {
    expect(isFeeEligibleStudent({ status: 'A', studentStatus: 'Running' })).toBe(true);
    expect(isFeeEligibleStudent({ status: 'A' })).toBe(true);
    expect(isFeeEligibleStudent({ status: 'A', studentStatus: 'Irregular' })).toBe(false);
    expect(isFeeEligibleStudent({ status: 'I', studentStatus: 'Left on TC' })).toBe(false);
    expect(isFeeEligibleStudent({ status: 'I' })).toBe(false);
  });
});
