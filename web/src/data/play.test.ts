import { describe, expect, it, vi } from 'vitest';
import { setSoundOn, soundOn, wanted, watchSound } from './play';

/**
 * The sound setting, which is the only part of play.ts that can be tested
 * without a browser: the notes themselves are drawn by an AudioContext, and
 * these tests run in node.
 *
 * The decision is pure for exactly that reason -- play() asks wanted() about
 * a stored string, so the rule can be checked here even though the storing
 * cannot be.
 */

describe('wanted', () => {
  it('is on when nothing has been stored', () => {
    // A gate scanner nobody can hear is worse than useless, so the default
    // has to be on -- a school that never finds the switch still gets the bell.
    expect(wanted(null)).toBe(true);
  });

  it('is on when the device said on', () => {
    expect(wanted('on')).toBe(true);
  });

  it('is off only for the exact word', () => {
    expect(wanted('off')).toBe(false);
  });

  it('is on for anything else stored there', () => {
    // Silence must be chosen deliberately. A key left over from another
    // version, or written by hand, is not that choice.
    expect(wanted('')).toBe(true);
    expect(wanted('OFF')).toBe(true);
    expect(wanted('false')).toBe(true);
    expect(wanted('0')).toBe(true);
  });
});

describe('soundOn', () => {
  it('is on where there is nowhere to store it', () => {
    // No localStorage in node, which is the same position as a locked-down
    // private window: unreadable means on, never silent by accident.
    expect(soundOn()).toBe(true);
  });
});

describe('watchSound', () => {
  it('tells a watcher when the setting is changed', () => {
    const told = vi.fn();
    const stop = watchSound(told);
    setSoundOn(false);
    expect(told).toHaveBeenCalledTimes(1);
    setSoundOn(true);
    expect(told).toHaveBeenCalledTimes(2);
    stop();
  });

  it('tells every watcher, because the switch is shown in two places', () => {
    const bar = vi.fn();
    const gate = vi.fn();
    const stopBar = watchSound(bar);
    const stopGate = watchSound(gate);
    setSoundOn(false);
    expect(bar).toHaveBeenCalledTimes(1);
    expect(gate).toHaveBeenCalledTimes(1);
    stopBar();
    stopGate();
  });

  it('stops telling one that has gone away', () => {
    // A screen that has been navigated away from must not be asked to
    // re-render: React treats that as a leak, and rightly.
    const told = vi.fn();
    watchSound(told)();
    setSoundOn(false);
    expect(told).not.toHaveBeenCalled();
  });
});
