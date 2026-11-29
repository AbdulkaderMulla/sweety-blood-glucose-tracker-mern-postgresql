import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidDateString, summarizeReadings, validateReading } from '../src/lib/validation.js';

test('reading validation accepts a complete reading at both value boundaries', () => {
  assert.deepEqual(validateReading({ date: '2026-11-29', slot: 'morning', value: 40 }, '2026-11-29'), []);
  assert.deepEqual(validateReading({ date: '2026-11-29', slot: 'after_dinner', value: '600' }, '2026-11-29'), []);
});

test('reading validation gives the requested messages for missing and invalid values', () => {
  assert.equal(validateReading({ date: '2026-11-29', slot: 'morning', value: '' }, '2026-11-29')[0], 'Please enter a glucose value.');
  assert.equal(validateReading({ date: '2026-11-29', slot: 'morning', value: 39 }, '2026-11-29')[0], 'Value must be between 40 and 600 mg/dl.');
  assert.equal(validateReading({ date: '2026-11-29', slot: 'morning', value: '1e2' }, '2026-11-29')[0], 'Value must be between 40 and 600 mg/dl.');
});

test('reading validation rejects future dates, malformed dates and unknown slots', () => {
  assert.ok(validateReading({ date: '2026-11-30', slot: 'morning', value: 100 }, '2026-11-29').includes('Date cannot be in the future.'));
  assert.equal(isValidDateString('2026-02-29'), false);
  assert.equal(isValidDateString('2024-02-29'), true);
  assert.equal(isValidDateString('0000-01-01'), false);
  assert.ok(validateReading({ date: '2026-11-29', slot: 'night', value: 100 }, '2026-11-29').includes('Please choose a valid time slot.'));
});

test('report summary handles empty readings and rounds the average to one decimal place', () => {
  assert.deepEqual(summarizeReadings([]), { count: 0, highest: null, lowest: null, average: null });
  assert.deepEqual(summarizeReadings([{ value: 100 }, { value: 101 }, { value: 104 }]), {
    count: 3, highest: 104, lowest: 100, average: 101.7,
  });
});
