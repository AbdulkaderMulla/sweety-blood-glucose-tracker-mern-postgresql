export const SLOTS = [
  { id: 'morning', label: 'Morning (fasting)' },
  { id: 'after_breakfast', label: 'After breakfast' },
  { id: 'after_lunch', label: 'After lunch' },
  { id: 'after_dinner', label: 'After dinner' },
];

export const SLOT_LABELS = Object.fromEntries(SLOTS.map(({ id, label }) => [id, label]));

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDateString(value) {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return false;
  if (Number(value.slice(0, 4)) < 1) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export function dateInTimeZone(date = new Date(), timeZone = process.env.APP_TIME_ZONE || 'UTC') {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const part = (type) => parts.find((item) => item.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function validateReading(input, today = dateInTimeZone()) {
  const errors = [];
  const { date, slot, value } = input ?? {};

  if (value === '' || value === null || value === undefined) {
    errors.push('Please enter a glucose value.');
  } else if (!isWholeNumber(value) || Number(value) < 40 || Number(value) > 600) {
    errors.push('Value must be between 40 and 600 mg/dl.');
  }

  if (!isValidDateString(date)) {
    errors.push('Please enter a valid date.');
  } else if (date > today) {
    errors.push('Date cannot be in the future.');
  }

  if (!SLOTS.some((candidate) => candidate.id === slot)) {
    errors.push('Please choose a valid time slot.');
  }

  return errors;
}

function isWholeNumber(value) {
  if (typeof value === 'number') return Number.isInteger(value);
  return typeof value === 'string' && /^\d+$/.test(value.trim());
}

export function summarizeReadings(readings) {
  if (readings.length === 0) return { count: 0, highest: null, lowest: null, average: null };
  const values = readings.map((reading) => Number(reading.value));
  const sum = values.reduce((total, value) => total + value, 0);
  return {
    count: values.length,
    highest: Math.max(...values),
    lowest: Math.min(...values),
    average: Math.round((sum / values.length) * 10) / 10,
  };
}
