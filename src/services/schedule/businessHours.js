const WEEKDAYS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

const toMinutes = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/**
 * Returns true when `now` falls inside the configured opening hours (in the configured time zone).
 * Supports overnight ranges (e.g. 22:00–02:00) and "start === end" meaning open all day.
 */
export function isWithinBusinessHours(config, now = new Date()) {
  if (!config?.enabled) return true;

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: config.timezone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type) => parts.find((p) => p.type === type)?.value;

  const day = WEEKDAYS[get('weekday')];
  const minutes = (Number(get('hour')) % 24) * 60 + Number(get('minute'));
  const start = toMinutes(config.start);
  const end = toMinutes(config.end);
  const days = config.days ?? [];

  if (start === end) return days.includes(day);
  if (start < end) return days.includes(day) && minutes >= start && minutes < end;
  // Overnight range: the late part belongs to today, the early part to yesterday's shift.
  if (minutes >= start) return days.includes(day);
  if (minutes < end) return days.includes((day + 6) % 7);
  return false;
}
