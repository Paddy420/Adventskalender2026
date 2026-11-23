import { describe, it, expect } from 'vitest';
import { computeGateStatus, getDaysUntilUnlock, getMidnightUtcForTimezone } from './dateGate.js';
import { createSessionToken, verifySessionToken } from './auth.js';

describe('dateGate (Europe/Berlin)', () => {
  it('locks all doors before December 1st', () => {
    // 2026-11-30 22:59:59 UTC = 2026-11-30 23:59:59 CET (Berlin)
    const now = new Date('2026-11-30T22:59:59Z');
    const gate = computeGateStatus({ now, calendarYear: 2026, timeZone: 'Europe/Berlin' });
    expect(gate.isBeforeAdvent).toBe(true);
    expect(gate.maxUnlockedDay).toBe(0);
    expect(gate.todayDay).toBeNull();
    expect(getDaysUntilUnlock(1, gate, 2026)).toBe(1);
    expect(getDaysUntilUnlock(24, gate, 2026)).toBe(24);
  });

  it('unlocks Door 1 right at midnight Europe/Berlin (23:00 UTC)', () => {
    // 2026-11-30 23:00:00 UTC = 2026-12-01 00:00:00 CET (Berlin)
    const now = new Date('2026-11-30T23:00:00Z');
    const gate = computeGateStatus({ now, calendarYear: 2026, timeZone: 'Europe/Berlin' });
    expect(gate.isBeforeAdvent).toBe(false);
    expect(gate.maxUnlockedDay).toBe(1);
    expect(gate.todayDay).toBe(1);
    expect(getDaysUntilUnlock(1, gate, 2026)).toBe(0);
    expect(getDaysUntilUnlock(2, gate, 2026)).toBe(1);
  });

  it('unlocks Doors 1..12 on December 12th', () => {
    const now = new Date('2026-12-12T10:00:00Z');
    const gate = computeGateStatus({ now, calendarYear: 2026, timeZone: 'Europe/Berlin' });
    expect(gate.maxUnlockedDay).toBe(12);
    expect(gate.todayDay).toBe(12);
    expect(getDaysUntilUnlock(12, gate, 2026)).toBe(0);
    expect(getDaysUntilUnlock(13, gate, 2026)).toBe(1);
    expect(getDaysUntilUnlock(24, gate, 2026)).toBe(12);
  });

  it('unlocks all 24 doors on Dec 24 and stays unlocked after Dec 24', () => {
    const dec24 = computeGateStatus({ now: new Date('2026-12-24T18:00:00Z'), calendarYear: 2026, timeZone: 'Europe/Berlin' });
    expect(dec24.maxUnlockedDay).toBe(24);
    expect(dec24.todayDay).toBe(24);
    expect(dec24.isAfterAdvent).toBe(false);

    const dec26 = computeGateStatus({ now: new Date('2026-12-26T10:00:00Z'), calendarYear: 2026, timeZone: 'Europe/Berlin' });
    expect(dec26.maxUnlockedDay).toBe(24);
    expect(dec26.todayDay).toBeNull();
    expect(dec26.isAfterAdvent).toBe(true);
  });

  it('supports simulatedDate only in previewMode', () => {
    const nov23 = new Date('2026-11-23T19:00:00Z');
    const nonPreview = computeGateStatus({
      now: nov23,
      calendarYear: 2026,
      timeZone: 'Europe/Berlin',
      previewMode: false,
      simulatedDateStr: '2026-12-15',
    });
    expect(nonPreview.maxUnlockedDay).toBe(0);

    const preview = computeGateStatus({
      now: nov23,
      calendarYear: 2026,
      timeZone: 'Europe/Berlin',
      previewMode: true,
      simulatedDateStr: '2026-12-15',
    });
    expect(preview.maxUnlockedDay).toBe(15);
    expect(preview.todayDay).toBe(15);
    expect(preview.simulatedDate).toBe('2026-12-15');
  });

  it('computes Dec 1 midnight UTC in Europe/Berlin accurately', () => {
    const start = getMidnightUtcForTimezone(2026, 12, 1, 'Europe/Berlin');
    expect(start.toISOString()).toBe('2026-11-30T23:00:00.000Z');
  });
});

describe('auth session tokens', () => {
  it('signs and verifies valid tokens and rejects tampered ones', () => {
    const secret = 'test-secret-123';
    const token = createSessionToken(secret);
    expect(verifySessionToken(token, secret)).toBe(true);
    expect(verifySessionToken(token, 'wrong-secret')).toBe(false);
    expect(verifySessionToken(`${token}a`, secret)).toBe(false);
    expect(verifySessionToken(undefined, secret)).toBe(false);
  });
});
