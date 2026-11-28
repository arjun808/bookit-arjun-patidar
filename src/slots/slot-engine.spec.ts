import { generateSlots, type SlotConfig } from './slot-engine';

describe('generateSlots', () => {
  const monToFriConfig: SlotConfig = {
    timezone: 'Asia/Kolkata',
    slotMinutes: 30,
    weeklyHours: [
      { day: 1, start: '10:00', end: '13:00' },
      { day: 2, start: '10:00', end: '13:00' },
      { day: 3, start: '10:00', end: '13:00' },
      { day: 4, start: '10:00', end: '13:00' },
      { day: 5, start: '10:00', end: '13:00' },
    ],
  };

  it('UC1: returns 6 UTC slots from 04:30Z to 07:00Z for Asia/Kolkata Mon 2026-12-07', () => {
    const slots = generateSlots(monToFriConfig, '2026-12-07');

    expect(slots).toEqual([
      '2026-12-07T04:30:00Z',
      '2026-12-07T05:00:00Z',
      '2026-12-07T05:30:00Z',
      '2026-12-07T06:00:00Z',
      '2026-12-07T06:30:00Z',
      '2026-12-07T07:00:00Z',
    ]);
  });

  it('returns [] on a Saturday when host only works Mon-Fri', () => {
    expect(generateSlots(monToFriConfig, '2026-12-12')).toEqual([]);
  });

  it('drops the trailing partial slot when window is not divisible by slotMinutes', () => {
    const config: SlotConfig = {
      timezone: 'UTC',
      slotMinutes: 30,
      weeklyHours: [{ day: 1, start: '10:00', end: '12:45' }],
    };

    expect(generateSlots(config, '2026-12-07')).toEqual([
      '2026-12-07T10:00:00Z',
      '2026-12-07T10:30:00Z',
      '2026-12-07T11:00:00Z',
      '2026-12-07T11:30:00Z',
      '2026-12-07T12:00:00Z',
    ]);
  });

  it('includes and sorts slots across multiple windows on the same day', () => {
    const config: SlotConfig = {
      timezone: 'UTC',
      slotMinutes: 60,
      weeklyHours: [
        { day: 1, start: '14:00', end: '16:00' },
        { day: 1, start: '10:00', end: '12:00' },
      ],
    };

    expect(generateSlots(config, '2026-12-07')).toEqual([
      '2026-12-07T10:00:00Z',
      '2026-12-07T11:00:00Z',
      '2026-12-07T14:00:00Z',
      '2026-12-07T15:00:00Z',
    ]);
  });

  it('handles DST accurately for America/New_York in winter (EST) and summer (EDT)', () => {
    const config: SlotConfig = {
      timezone: 'America/New_York',
      slotMinutes: 60,
      weeklyHours: [{ day: 1, start: '09:00', end: '10:00' }],
    };

    expect(generateSlots(config, '2026-12-07')).toEqual([
      '2026-12-07T14:00:00Z',
    ]);
    expect(generateSlots(config, '2026-07-06')).toEqual([
      '2026-07-06T13:00:00Z',
    ]);
  });

  it('throws an error for an invalid date string', () => {
    expect(() => generateSlots(monToFriConfig, '2026-02-30')).toThrow();
    expect(() => generateSlots(monToFriConfig, 'not-a-date')).toThrow();
  });
});
