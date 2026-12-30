import { describe, expect, it } from 'vitest';
import type { Subject } from './exams';
import { EMPTY_SUBJECT_FILTER, filterSubjects, subjectSummaryCounts } from './subjectcatalog';

const subj = (over: Partial<Subject> & { subjectId: string; subjectName: string }): Subject => ({
  classNames: ['Class 9', 'Class 10'],
  fullMarks: 100,
  isOptional: false,
  sortOrder: 1,
  ...over,
});

describe('subjectcatalog helpers', () => {
  const catalog: Subject[] = [
    subj({ subjectId: 'BAN1', subjectName: 'Bangla 1st Paper', subjectCode: '101', combineGroup: 'BAN', classNames: ['Class 6', 'Class 9'] }),
    subj({ subjectId: 'PHY', subjectName: 'Physics', subjectCode: '136', groupNames: ['Science'] }),
    subj({ subjectId: 'HIST', subjectName: 'History', subjectCode: '153', groupNames: ['Humanities'] }),
    subj({ subjectId: 'HMATH', subjectName: 'Higher Maths', subjectCode: '126', groupNames: ['Science'], isOptional: true }),
  ];

  it('filters by class, group, optional flag, and query', () => {
    expect(filterSubjects(catalog, { ...EMPTY_SUBJECT_FILTER, className: 'Class 6' }).map((s) => s.subjectId))
      .toEqual(['BAN1']);
    expect(filterSubjects(catalog, { ...EMPTY_SUBJECT_FILTER, groupName: 'Science' }).map((s) => s.subjectId))
      .toEqual(['BAN1', 'PHY', 'HMATH']);
    expect(filterSubjects(catalog, { ...EMPTY_SUBJECT_FILTER, optionalOnly: true }).map((s) => s.subjectId))
      .toEqual(['HMATH']);
    expect(filterSubjects(catalog, { ...EMPTY_SUBJECT_FILTER, query: '136' }).map((s) => s.subjectId))
      .toEqual(['PHY']);
  });

  it('summarises compulsory, optional, and combined papers', () => {
    expect(subjectSummaryCounts(catalog)).toEqual({
      total: 4,
      compulsory: 3,
      optional: 1,
      combined: 1,
    });
  });
});
