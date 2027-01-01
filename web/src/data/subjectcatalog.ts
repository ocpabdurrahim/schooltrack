import type { Subject } from './exams';
import type { Component } from './grading';
import { normalGroup } from './groups';
import { autoBanglaSubjectName } from '../i18n';

/**
 * Shared mark component patterns & curriculum filtering helpers used by both
 * the standalone Subjects Module (`Subjects.tsx`) and `Exams.tsx`.
 */
export const SUBJECT_PART_PATTERNS: { label: string; components: Component[] }[] = [
  { label: 'One mark, no parts', components: [] },
  {
    label: 'CQ 70 + MCQ 30',
    components: [{ name: 'CQ', max: 70, pass: 23 }, { name: 'MCQ', max: 30, pass: 10 }],
  },
  {
    label: 'CQ 50 + MCQ 25 + Practical 25',
    components: [
      { name: 'CQ', max: 50, pass: 17 },
      { name: 'MCQ', max: 25, pass: 8 },
      { name: 'PRACTICAL', max: 25, pass: 8 },
    ],
  },
  {
    label: 'CQ 25 + MCQ 25 (out of 50)',
    components: [{ name: 'CQ', max: 25, pass: 8 }, { name: 'MCQ', max: 25, pass: 8 }],
  },
  { label: 'Written 100', components: [{ name: 'WRITTEN', max: 100, pass: 0 }] },
];

export type SubjectFilter = {
  className: string;
  groupName: string;
  optionalOnly: boolean;
  query: string;
};

export const EMPTY_SUBJECT_FILTER: SubjectFilter = {
  className: '',
  groupName: '',
  optionalOnly: false,
  query: '',
};

export function filterSubjects(
  subjects: readonly Subject[],
  filter: SubjectFilter,
): Subject[] {
  const needle = filter.query.trim().toLowerCase();
  const wantedGroup = filter.groupName ? normalGroup(filter.groupName) : '';

  return subjects.filter((s) => {
    if (filter.className && !(s.classNames ?? []).includes(filter.className)) return false;
    if (wantedGroup) {
      const gList = (s.groupNames ?? []).map(normalGroup);
      // An empty groupNames array means all groups sit this subject.
      if (gList.length > 0 && !gList.includes(wantedGroup)) return false;
    }
    if (filter.optionalOnly && !s.isOptional) return false;
    if (needle) {
      const nameHit = s.subjectName.toLowerCase().includes(needle);
      const bnHit = (s.subjectNameBn ?? autoBanglaSubjectName(s.subjectName)).toLowerCase().includes(needle);
      const codeHit = (s.subjectCode ?? '').toLowerCase().includes(needle);
      const combineHit = (s.combineGroup ?? '').toLowerCase().includes(needle);
      if (!nameHit && !bnHit && !codeHit && !combineHit) return false;
    }
    return true;
  });
}

export function subjectSummaryCounts(subjects: readonly Subject[]): {
  total: number;
  compulsory: number;
  optional: number;
  combined: number;
} {
  let compulsory = 0;
  let optional = 0;
  let combined = 0;
  for (const s of subjects) {
    if (s.isOptional) optional += 1;
    else compulsory += 1;
    if ((s.combineGroup ?? '').trim()) combined += 1;
  }
  return { total: subjects.length, compulsory, optional, combined };
}
