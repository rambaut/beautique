/**
 * The ticks of a time axis: for calendar dates, at years, months or days as
 * the span of the axis calls for; for decimal years and ages, at round numbers.
 */

import { parseDate } from './data';

export interface AxisTick {
  /** Where the tick is: a decimal year, or a number on a numeric axis. */
  value: number;
  /** The label at the tick: a year, a month or a day of the month; or the number. */
  label: string;
  /**
   * The label of the larger unit that begins at the tick, shown on a second line: the year where
   * ticks are months, the month and year where they are days. Also on the first tick.
   */
  group?: string;
}

export type CalendarUnit = 'year' | 'month' | 'day';

export interface CalendarAxis {
  unit: CalendarUnit;
  /** How many of the unit there are between ticks. */
  step: number;
  ticks: AxisTick[];
}

export const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// the steps between ticks, finest first, with their lengths in years
const STEPS: { unit: CalendarUnit; step: number; years: number }[] = [
  ...[1, 2, 7, 14].map((step) => ({ unit: 'day' as const, step, years: step / 365.25 })),
  ...[1, 2, 3, 6].map((step) => ({ unit: 'month' as const, step, years: step / 12 })),
  ...[1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].map((step) => ({ unit: 'year' as const, step, years: step })),
];

const decimalYear = (year: number, month: number, day: number): number =>
  (parseDate(`${String(year).padStart(4, '0')}-${month}-${day}`) as { value: number }).value;

const daysInMonth = (year: number, month: number): number => new Date(Date.UTC(year, month, 0)).getUTCDate();

/**
 * Ticks for an axis of calendar dates from `min` to `max` (decimal years): the
 * finest of days, weeks, months and years that gives no more than about
 * `target` ticks. Ticks fall on the first of a month or of a year where they can.
 */
export function calendarTicks(min: number, max: number, target = 8): CalendarAxis {
  const span = Math.max(max - min, 1e-9);
  const { unit, step } = STEPS.find((s) => span / s.years <= target) ?? STEPS[STEPS.length - 1];
  const ticks: AxisTick[] = [];
  const add = (value: number, label: string, group?: string): void => {
    // a little slack, so that a tick at the very end of the axis is kept
    if (value < min - span * 1e-6 || value > max + span * 1e-6) return;
    ticks.push({ value, label, ...(group !== undefined && (ticks.length === 0 || group !== '') ? { group } : {}) });
  };
  const firstYear = Math.floor(min);
  const lastYear = Math.floor(max);
  if (unit === 'year') {
    for (let year = Math.ceil(firstYear / step) * step; year <= lastYear + 1; year += step) add(year, String(year));
  } else if (unit === 'month') {
    for (let year = firstYear; year <= lastYear; year++) {
      for (let month = 1; month <= 12; month += step) {
        // the year is named at its first month, and at the first tick of the axis
        add(decimalYear(year, month, 1), MONTH_NAMES[month - 1], month === 1 || ticks.length === 0 ? String(year) : '');
      }
    }
  } else {
    for (let year = firstYear; year <= lastYear; year++) {
      for (let month = 1; month <= 12; month++) {
        const days = daysInMonth(year, month);
        // days are counted from the first of the month; a last tick too near the next month is left out
        for (let day = 1; day <= days - (step > 1 ? Math.floor(step / 2) : 0); day += step) {
          add(
            decimalYear(year, month, day),
            String(day),
            day === 1 || ticks.length === 0 ? `${MONTH_NAMES[month - 1]} ${year}` : '',
          );
        }
      }
    }
  }
  for (const tick of ticks) if (tick.group === '') delete tick.group;
  return { unit, step, ticks };
}

/** Ticks at round numbers (1, 2 or 5 times a power of ten) from `min` to `max`, no more than about `target` of them. */
export function numericTicks(min: number, max: number, target = 8): AxisTick[] {
  const span = Math.max(max - min, 1e-9);
  const rough = span / target;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => span / s <= target) as number;
  const places = Math.max(0, -Math.floor(Math.log10(step)));
  const ticks: AxisTick[] = [];
  for (let i = Math.ceil((min - span * 1e-6) / step); i * step <= max + span * 1e-6; i++) {
    const value = Number((i * step).toFixed(places));
    ticks.push({ value, label: value.toFixed(places) });
  }
  return ticks;
}
