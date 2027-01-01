import { describe, expect, it } from 'vitest';
import {
  autoBanglaSubjectName,
  fmtMark,
  normalizeBanglaDigits,
  schoolAddressFor,
  schoolNameFor,
  setLang,
  studentDisplayName,
  subjectDisplayName,
  toBanglaDigits,
  tr,
  trClassName,
  trExamName,
  trFeeHead,
  trPeriodLabel,
  transliterateNameToBn,
} from './i18n';
import { shortReligionBn } from './data/shortnames';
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
    expect(subjectDisplayName({ subjectName: 'Higher Maths' }, 'bn')).toBe('উচ্চতর গণিত');
    expect(subjectDisplayName({ subjectName: 'Agriculture' }, 'bn')).toBe('কৃষি শিক্ষা');
    expect(subjectDisplayName({ subjectName: 'Agriculture Studies' }, 'bn')).toBe('কৃষি শিক্ষা');
    expect(shortReligionBn('Islam and Moral Education')).toBe('ইসলাম');
    expect(shortReligionBn('Hindu Religion')).toBe('হিন্দু');
    expect(['Islam and Morality Education', 'Hindu Religion'].map((n) => shortReligionBn(n)).join('/')).toBe('ইসলাম/হিন্দু');
    expect(autoBanglaSubjectName('Biology CQ')).toBe('জীববিজ্ঞান সৃজনশীল');
  });

  it('translates class names, exams, and navigation labels cleanly', () => {
    expect(trClassName('Class 8', 'bn')).toBe('৮ম শ্রেণি');
    expect(trExamName('Annual Exam 2027', 'bn')).toBe('বার্ষিক পরীক্ষা ২০২৭');
    expect(tr('Enter marks', 'bn')).toBe('নম্বর এন্ট্রি');
  });

  it('translates receipt-book and registration fee heads and session periods', () => {
    expect(trFeeHead('RECEIPT BOOK PRICE', 'bn')).toBe('রসিদ বইয়ের মূল্য');
    expect(trFeeHead('Registration Fee', 'bn')).toBe('নিবন্ধন ফি');
    expect(trPeriodLabel('SESSION-2027', 'bn')).toBe('সেশন-২০২৭');
    expect(trPeriodLabel('JAN-2027', 'bn')).toBe('জানু-২০২৭');
    expect(tr('SESSION-2027', 'bn')).toBe('সেশন-২০২৭');
    expect(trFeeHead('Registration Fee', 'en')).toBe('Registration Fee');
    expect(trPeriodLabel('SESSION-2027', 'en')).toBe('SESSION-2027');
    expect(trFeeHead('Lab Fee', 'bn')).toBe('ল্যাব ফি');
    expect(tr('Annual / One-Time', 'bn')).toBe('বার্ষিক / এককালীন');
    expect(tr('Monthly (12x/year)', 'bn')).toBe('মাসিক (বছরে ১২ বার)');
    expect(tr('Per Term (2x/year)', 'bn')).toBe('প্রতি পর্বে (বছরে ২ বার)');
    expect(tr('Per Absence Day', 'bn')).toBe('প্রতি অনুপস্থিতির দিন');
    expect(tr('Collected Fees by Category', 'bn')).toBe('খাত অনুযায়ী আদায়কৃত ফি');
    expect(tr('January 2027', 'bn')).toBe('জানুয়ারি ২০২৭');
    expect(tr('Basic', 'bn')).toBe('মূল বেতন');
    expect(tr('House rent', 'bn')).toBe('বাড়ি ভাড়া');
    expect(tr('Cheque', 'bn')).toBe('চেক');
  });

  it('resolves Matkhola school name and address in Bangla', () => {
    expect(schoolNameFor('Matkhola ML High School', undefined, 'bn')).toBe(
      'মঠখোলা বহুমুখী উচ্চ বিদ্যালয়',
    );
    expect(schoolAddressFor('Matkhola, Pakundia, Kishoreganj', undefined, 'bn')).toBe(
      'মঠখোলা, পাকুন্দিয়া, কিশোরগঞ্জ',
    );
    expect(schoolNameFor('Matkhola ML High School', 'কাস্টম নাম', 'bn')).toBe('কাস্টম নাম');
    expect(schoolNameFor('Matkhola ML High School', 'মঠখোলা বহুমুখী উচ্চ বিদ্যালয়', 'en')).toBe(
      'Matkhola ML High School',
    );
  });

  it('transliterates student names and prefers explicit Bangla overrides', () => {
    expect(transliterateNameToBn('Md. Abdur Rahim')).toBe('মোঃ আবদুর রহিম');
    expect(transliterateNameToBn('Nusrat Jahan')).toBe('নুসরাত জাহান');
    expect(transliterateNameToBn('Lamia')).toBe('লামিয়া');
    expect(studentDisplayName({ fullName: 'Lamia', fullNameBn: 'লামিয়া আক্তার' }, 'bn')).toBe(
      'লামিয়া আক্তার',
    );
    expect(studentDisplayName({ fullName: 'Lamia', fullNameBn: 'লামিয়া আক্তার' }, 'en')).toBe(
      'Lamia',
    );
  });
});
