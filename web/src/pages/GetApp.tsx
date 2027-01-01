import { Link } from 'react-router-dom';
import LanguageToggle from '../components/LanguageToggle';
import { bi, fmtNum, useLang } from '../i18n';

/** Where every release lives. The newest is always the one at the top. */
const RELEASES = 'https://github.com/ocpabdurrahim/schooltrack/releases/latest';

/**
 * How to put SchoolTrack on an Android phone.
 *
 * Deliberately reachable WITHOUT signing in: the person who most needs this
 * page is the one who has just been told "install the app" and has no account
 * yet. It is linked from the sign-in page for that reason.
 *
 * The app is not on Google Play, so this page has to do the job the Play
 * listing would: say what it is, where the file comes from, and what Android
 * will say about it. Every warning below is one a real phone shows — leaving
 * them out would leave a parent stuck at the first dialog, assuming the file
 * is broken when it is only unfamiliar.
 */
export default function GetApp() {
  const lang = useLang();
  const step = { marginBottom: 14 } as const;

  return (
    <div className="wrap">
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <h1>{bi('The Android app', 'অ্যান্ড্রয়েড অ্যাপ', lang)}</h1>
            <h2>{bi('SchoolTrack on a phone — the same school, the same records', 'ফোনে SchoolTrack — একই বিদ্যালয়, একই তথ্য', lang)}</h2>
          </div>
          <LanguageToggle />
        </div>

        <p>
          {bi(
            'The phone app does everything the website does: attendance, marks, results, fees and salaries, against the same records. Either can be used, and the school is free to use both at once.',
            'ওয়েবসাইটে যা যা করা যায় — উপস্থিতি, নম্বর এন্ট্রি, ফলাফল, ফি ও বেতন — সবই ফোন অ্যাপে একই তথ্যের ওপর কাজ করে। যেকোনো একটি বা দুটিই একসাথে ব্যবহার করা যাবে।',
            lang,
          )}
        </p>

        <a className="t-Button" href={RELEASES} target="_blank" rel="noreferrer">
          <button style={{ width: '100%' }}>{bi('Download the app (Android)', 'অ্যাপ ডাউনলোড করুন (অ্যান্ড্রয়েড)', lang)}</button>
        </a>

        <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 10, marginBottom: 0 }}>
          {lang === 'bn' ? (
            <>এই বাটনে চাপ দিলে সর্বশেষ রিলিজ পাতা খুলবে। ডাউনলোড করতে <strong>.apk</strong> দিয়ে শেষ হওয়া ফাইলটিতে ট্যাপ করুন।</>
          ) : (
            <>That link opens the latest release. Tap the file ending in
              {' '}<strong>.apk</strong> to download it.</>
          )}
        </p>
      </div>

      <div className="card">
        <h2>{bi('Installing it', 'ইনস্টল করার নিয়ম', lang)}</h2>

        <div style={step}>
          <strong>{bi('1. Download the .apk', '১. .apk ফাইলটি ডাউনলোড করুন', lang)}</strong>
          <div style={{ color: 'var(--muted)' }}>
            {bi(
              'From the button above. The file is about 35 MB.',
              `ওপরের বাটন থেকে। ফাইলটির আকার প্রায় ${fmtNum(35, lang)} মেগাবাইট।`,
              lang,
            )}
          </div>
        </div>

        <div style={step}>
          <strong>{bi('2. Allow the install', '২. ইনস্টল করার অনুমতি দিন', lang)}</strong>
          <div style={{ color: 'var(--muted)' }}>
            {bi(
              'Android will ask whether to allow installing apps from this source — that is the browser asking, and it only has to be answered once.',
              'অ্যান্ড্রয়েড এই উৎস থেকে অ্যাপ ইনস্টল করার অনুমতি চাইতে পারে — এটি ব্রাউজারের অনুমতির বার্তা, যা কেবল একবারই দিতে হয়।',
              lang,
            )}
          </div>
        </div>

        <div style={step}>
          <strong>{bi('3. Google may offer to scan it', '৩. গুগল স্ক্যান করার প্রস্তাব দিতে পারে', lang)}</strong>
          <div style={{ color: 'var(--muted)' }}>
            {bi(
              "Play Protect sometimes says it has not seen this app before. That is Google not recognising a small school's app, not a fault. Let it scan; it comes back clean, and the install carries on.",
              'Play Protect কখনো কখনো জানাতে পারে যে এটি আগে দেখেনি। বিদ্যালয়ের নিজস্ব অ্যাপ বলে এমনটি দেখায়, এটি কোনো সমস্যা নয়। স্ক্যান করতে দিন; যাচাই শেষে নিরাপদ দেখাবে এবং ইনস্টল চলবে।',
              lang,
            )}
          </div>
        </div>

        <div style={{ ...step, marginBottom: 0 }}>
          <strong>{bi('4. Sign in with the same account', '৪. একই অ্যাকাউন্ট দিয়ে সাইন ইন করুন', lang)}</strong>
          <div style={{ color: 'var(--muted)' }}>
            {bi(
              'The account used on this website works on the phone. What a person can see and change is the same on both.',
              'এই ওয়েবসাইটে ব্যবহৃত অ্যাকাউন্ট দিয়েই ফোনে লগইন করা যাবে। উভয় জায়গায় একই তথ্য ও অনুমতি পাওয়া যাবে।',
              lang,
            )}
          </div>
        </div>
      </div>

      <div className="card">
        <h2>{bi('Afterwards', 'ইনস্টলের পর', lang)}</h2>
        <p style={{ marginTop: 0 }}>
          {lang === 'bn' ? (
            <><strong>অ্যাপটি নিজেই আপডেট হয়।</strong> নতুন সংস্করণ এলে অ্যাপ স্বয়ংক্রিয়ভাবে তা পরীক্ষা করে ইনস্টল করে নেয় — কেবল প্রথমবার ইনস্টলের সময় বা ফোন রিসেট করা হলে এই পাতাটি প্রয়োজন হয়।</>
          ) : (
            <><strong>It updates itself.</strong> The app checks for a new version
              on its own and installs it in the background — this page is only
              needed for the first install, or for a phone that has been wiped.</>
          )}
        </p>
        <p style={{ color: 'var(--muted)', fontSize: 14, marginBottom: 0 }}>
          {bi(
            'It needs Android 7 or newer. One phone, one account: signing in on a second phone is fine, but whoever signs in sees whatever their account is allowed to see, so staff accounts should not be shared.',
            `এর জন্য Android ${fmtNum(7, lang)} বা তার পরবর্তী সংস্করণ প্রয়োজন। এক ফোনে এক অ্যাকাউন্ট: দ্বিতীয় ফোনে সাইন-ইন করা যায়, তবে যিনি সাইন-ইন করবেন তিনি তাঁর অ্যাকাউন্টের সব অনুমতি পাবেন — তাই স্টাফ অ্যাকাউন্ট শেয়ার করা উচিত নয়।`,
            lang,
          )}
        </p>
      </div>

      <div className="card">
        <Link to="/login">{bi('← Back to sign in', '← সাইন-ইনে ফিরে যান', lang)}</Link>
      </div>
    </div>
  );
}
