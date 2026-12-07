import { describe, expect, it } from 'vitest';
import { lastEmail, worthRemembering } from './signin';

/**
 * What the sign-in screen will put back in the box.
 *
 * The rule is pure for the same reason the sound setting's is: these tests
 * run in node, where there is no localStorage to put anything in.
 */

describe('worthRemembering', () => {
  it('keeps the address in the form the app actually signs in with', () => {
    // Login.tsx calls signInWithEmailAndPassword with the address trimmed and
    // lowercased. Remembering the raw typing would prefill a box that does
    // not match what worked -- which looks identical and behaves differently.
    expect(worthRemembering('  Head@School.Example  ')).toBe('head@school.example');
  });

  it('keeps an ordinary address unchanged', () => {
    expect(worthRemembering('teacher@school.example')).toBe('teacher@school.example');
  });

  it('keeps nothing when nothing was typed', () => {
    expect(worthRemembering('')).toBe('');
    expect(worthRemembering('   ')).toBe('');
  });

  it('keeps nothing that is not an address', () => {
    // A half-typed box should not become the thing the next person sees.
    expect(worthRemembering('head')).toBe('');
    expect(worthRemembering('not an address')).toBe('');
  });

  it('is generous about what an address looks like', () => {
    // This decides what to PREFILL, not who may sign in. A stricter rule
    // here would only mean a teacher with an unusual address gets an empty
    // box, for no benefit at all -- the server decides who gets in.
    expect(worthRemembering('a@b')).toBe('a@b');
    expect(worthRemembering('first.last+marks@school.example.bd'))
      .toBe('first.last+marks@school.example.bd');
  });

  it('never keeps a password, whatever is passed to it', () => {
    // The guard that matters: this function's whole job is to be the only
    // thing this app remembers about signing in. A password has no @ in it,
    // and if it had one it still is not an address -- but the real defence
    // is that nothing ever calls this with one. See the file comment.
    expect(worthRemembering('hunter2')).toBe('');
  });
});

describe('lastEmail', () => {
  it('is empty where there is nowhere to store it', () => {
    // No localStorage in node, which is the same position as a locked-down
    // private window: an empty box, never a crash on the sign-in screen.
    expect(lastEmail()).toBe('');
  });
});
