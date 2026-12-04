/**
 * The class dropdown on /p/result is built from a public exam's classNames,
 * so what goes into that map decides whether a parent can get an answer at
 * all. These are the rules for it.
 */
import { describe, expect, it } from 'vitest';
import { classesOnShow } from './publicsite';

const routine = [
  { classId: 'class-6-a', subjectId: 's1', subjectName: 'BANGLA', date: '2026-12-10', startTime: '10:00', endTime: '13:00' },
  { classId: 'class-7-a', subjectId: 's1', subjectName: 'BANGLA', date: '2026-12-10', startTime: '10:00', endTime: '13:00' },
  { classId: 'class-6-a', subjectId: 's2', subjectName: 'ENGLISH', date: '2026-12-11', startTime: '10:00', endTime: '13:00' },
];

describe('which classes a public exam names', () => {
  it('names the classes that produced a slip, and no others', () => {
    expect(classesOnShow({
      resultClassIds: ['class-9-a', 'class-8-a'],
      routineShared: false,
      resultsShared: true,
    })).toEqual(['class-8-a', 'class-9-a']);
  });

  it('does NOT widen to the whole register when the routine goes up', () => {
    // The bug this file exists for: sharing a routine for classes 6 and 7
    // used to rewrite the map with every class on the register, putting
    // class 10 -- which has no results and no exam -- into the dropdown.
    const named = classesOnShow({
      routine,
      resultClassIds: ['class-9-a', 'class-8-a'],
      routineShared: true,
      resultsShared: true,
    });
    expect(named).toEqual(['class-6-a', 'class-7-a', 'class-8-a', 'class-9-a']);
    expect(named).not.toContain('class-10-a');
  });

  it('names the routine classes, because PublicHome labels its rows from this map', () => {
    expect(classesOnShow({ routine, routineShared: true, resultsShared: false }))
      .toEqual(['class-6-a', 'class-7-a']);
  });

  it('drops the result classes when the results come down, keeping the routine ones', () => {
    expect(classesOnShow({
      routine,
      resultClassIds: ['class-9-a'],
      routineShared: true,
      resultsShared: false,
    })).toEqual(['class-6-a', 'class-7-a']);
  });

  it('drops the routine classes when the routine comes down, keeping the result ones', () => {
    expect(classesOnShow({
      routine,
      resultClassIds: ['class-9-a'],
      routineShared: false,
      resultsShared: true,
    })).toEqual(['class-9-a']);
  });

  it('names nothing when nothing is shared', () => {
    expect(classesOnShow({ routine, resultClassIds: ['class-9-a'], routineShared: false, resultsShared: false }))
      .toEqual([]);
  });

  it('FALLS BACK to classNames for an exam shared before resultClassIds existed', () => {
    // The live Annual Exam is one of these. Without the fallback, the first
    // routine toggle would drop classes 8 and 9 out of the dropdown and
    // strand 123 slips that are perfectly reachable.
    expect(classesOnShow({
      classNames: { 'class-9-a': 'Class 9 - A', 'class-8-a': 'Class 8 - A' },
      routineShared: false,
      resultsShared: true,
    })).toEqual(['class-8-a', 'class-9-a']);
  });

  it('prefers resultClassIds over classNames once it is there', () => {
    // classNames may carry routine-only classes too, so it is the weaker
    // source: never let it put a class back among the result classes.
    expect(classesOnShow({
      classNames: { 'class-6-a': 'Class 6', 'class-9-a': 'Class 9 - A' },
      resultClassIds: ['class-9-a'],
      routineShared: false,
      resultsShared: true,
    })).toEqual(['class-9-a']);
  });

  it('counts a class once however many routine rows it has', () => {
    expect(classesOnShow({ routine, routineShared: true, resultsShared: false }))
      .toHaveLength(2);
  });

  it('copes with an exam that has neither field', () => {
    expect(classesOnShow({ routineShared: true, resultsShared: true })).toEqual([]);
  });
});
