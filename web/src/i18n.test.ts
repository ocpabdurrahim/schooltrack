import { describe, expect, it } from 'vitest';
import {
  autoBanglaSubjectName,
  fmtMark,
  normalizeBanglaDigits,
  setLang,
  subjectDisplayName,
  toBanglaDigits,
  tr,
  trClassName,
  trExamName,
} from './i18n';
import { gpaText, gradeFor } from './data/grading';

describe('bilingual i18n helpers', () => {
  it('converts Bangla and English numerals cleanly', () => {
    expect(normalizeBanglaDigits('৮৫.৫')).toBe('85.5');
    expect(normalizeBanglaDigits('০১২৩৪৫৬৭৮৯')).toBe('0123456789');
    expect(toBanglaDigits('85.5')).toBe('৮৫.৫');
    expect(fmtMark(78, 'bn')).toBe('৭৮');
    expect(fmtMark(78, 'en')).toBe('78');
    expect(fmtMark(null, 'bn')).toBe('—');
  });

  it('keeps grading letters and grade points in English even in Bangla mode', () => {
    setLang('bn');
    const g = gradeFor(85, 100);
    expect(g.letter).toBe('A+');
    expect(gpaText(g.point)).toBe('5.00');
    setLang('en');
  });

  it('maps stored Bangla subject names and built-in curriculum names', () => {
    expect(
      subjectDisplayName({ subjectName: 'Mathematics', subjectNameBn: 'গণিত (আবশ্যিক)' }, 'bn'),
    ).toBe('গণিত (আবশ্যিক)');
    expect(subjectDisplayName({ subjectName: 'Bangla 1st Paper' }, 'bn')).toBe('বাংলা ১ম পত্র');
    expect(subjectDisplayName({ subjectName: 'English 2nd Paper' }, 'bn')).toBe('ইংরেজি ২য় পত্র');
    expect(subjectDisplayName({ subjectName: 'Physics' }, 'bn')).toBe('পদার্থবিজ্ঞান');
    expect(autoBanglaSubjectName('Biology CQ')).toBe('জীববিজ্ঞান সৃজনশীল');
  });

  it('translates class names, exams, and navigation labels cleanly', () => {
    expect(trClassName('Class 8', 'bn')).toBe('৮ম শ্রেণি');
    expect(trExamName('Annual Exam 2027', 'bn')).toBe('বার্ষিক পরীক্ষা ২০২৭');
    expect(tr('Enter marks', 'bn')).toBe('নম্বর এন্ট্রি');
  });
});
