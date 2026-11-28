import { DateTime } from 'luxon';

export interface SlotConfig {
  timezone: string;
  slotMinutes: number;
  weeklyHours: { day: number; start: string; end: string }[];
}

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_24H_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

function parseLocalDate(date: string, timezone: string): DateTime {
  if (!ISO_DATE_REGEX.test(date)) {
    throw new Error(`Invalid date "${date}": expected YYYY-MM-DD format.`);
  }

  const localDate = DateTime.fromISO(date, { zone: timezone });
  if (!localDate.isValid) {
    throw new Error(
      `Invalid date "${date}" for timezone "${timezone}": ${localDate.invalidReason ?? 'unknown error'}.`,
    );
  }

  return localDate;
}

function parseTime(time: string): { hour: number; minute: number } {
  if (!TIME_24H_REGEX.test(time)) {
    throw new Error(`Invalid time "${time}": expected 24-hour HH:mm format.`);
  }

  const [hour, minute] = time.split(':').map(Number);
  return { hour, minute };
}

function buildWindowSlots(
  localDate: DateTime,
  startTime: string,
  endTime: string,
  slotMinutes: number,
): DateTime[] {
  const start = parseTime(startTime);
  const end = parseTime(endTime);

  const windowStart = localDate.set({
    hour: start.hour,
    minute: start.minute,
    second: 0,
    millisecond: 0,
  });
  const windowEnd = localDate.set({
    hour: end.hour,
    minute: end.minute,
    second: 0,
    millisecond: 0,
  });

  const slots: DateTime[] = [];
  let cursor = windowStart;

  // Compare epoch milliseconds so only complete slots fitting before windowEnd are included.
  while (
    cursor.plus({ minutes: slotMinutes }).toMillis() <= windowEnd.toMillis()
  ) {
    slots.push(cursor);
    cursor = cursor.plus({ minutes: slotMinutes });
  }

  return slots;
}

export function generateSlots(config: SlotConfig, date: string): string[] {
  if (!Number.isInteger(config.slotMinutes) || config.slotMinutes <= 0) {
    throw new Error('slotMinutes must be a positive integer.');
  }

  const localDate = parseLocalDate(date, config.timezone);
  const matchingWindows = config.weeklyHours.filter(
    (window) => window.day === localDate.weekday,
  );

  if (matchingWindows.length === 0) {
    return [];
  }

  const localSlots = matchingWindows.flatMap((window) =>
    buildWindowSlots(localDate, window.start, window.end, config.slotMinutes),
  );

  localSlots.sort((a, b) => a.toMillis() - b.toMillis());

  return localSlots.map((slot) => {
    const utcIso = slot.toUTC().toISO({ suppressMilliseconds: true });
    if (!utcIso) {
      throw new Error('Failed to format slot timestamp.');
    }
    return utcIso;
  });
}
