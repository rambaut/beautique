/**
 * Timelines: named divisions of time into epochs, shared by the models that
 * are piecewise in time (epoch clocks, birth-death-sampling models).
 *
 * Time is measured as height, in years before the most recent sample. With N
 * transitions there are N + 1 epochs; epoch 1 is the most recent and the last
 * epoch runs back without end.
 */

import { formatCalendarDate, parseDate, type DatePrecision } from './data';

export type TimeUnit = 'days' | 'weeks' | 'months' | 'years';

export const TIME_UNITS: Record<TimeUnit, { label: string; years: number }> = {
  days: { label: 'days', years: 1 / 365.25 },
  weeks: { label: 'weeks', years: 7 / 365.25 },
  months: { label: 'months', years: 1 / 12 },
  years: { label: 'years', years: 1 },
};

/**
 * How times are given, in the timelines and in the dates of the taxa in the BEAST file:
 * calendar: calendar dates, yyyy-MM-dd;
 * decimal: decimal years, 2020.5;
 * age: time before present (the most recent sample), in decimal years.
 */
export type TimeScale = 'calendar' | 'decimal' | 'age';

export const TIME_SCALES: Record<TimeScale, { label: string; help: string }> = {
  calendar: { label: 'Calendar dates', help: 'Dates are written as yyyy-MM-dd.' },
  decimal: { label: 'Decimal years', help: 'Dates are written as decimal years, such as 2020.5.' },
  age: {
    label: 'Time before present',
    help: 'Times are written in decimal years before the most recent sample, which is at 0.',
  },
};

export const DEFAULT_TIME_SCALE: TimeScale = 'calendar';

/**
 * The origin of the time scale: a date that stands as the present, in place of the date of the most
 * recent sample. Ages, and the transitions of timelines that are counted back, are counted from it.
 */
export interface TimeOrigin {
  /** The date as a decimal year. */
  value: number;
  /** The date as yyyy-MM-dd, when it was given as a calendar date. */
  calendar?: string;
}

/** Read an origin as typed: a calendar date or a decimal year. Blank text is no origin. */
export function parseOrigin(text: string | undefined): { origin?: TimeOrigin; problem?: string } {
  const value = (text ?? '').trim();
  if (value === '') return {};
  const parsed = /^\d{4}-\d{1,2}$/.test(value) ? null : parseDate(value);
  if (!parsed) return { problem: `"${value}" is not a date (use yyyy-MM-dd or a decimal year)` };
  return { origin: { value: parsed.value, ...(parsed.precision === 'day' ? { calendar: formatCalendarDate(parsed.value) } : {}) } };
}

/** The attributes of the `<date>` element that records the origin, in the time scale in use. */
export function originDateAttributes(
  origin: TimeOrigin,
  scale: TimeScale,
): { value: string | number; direction?: 'forwards' | 'backwards'; units?: 'years' } {
  if (scale === 'age') return { value: 0, direction: 'backwards', units: 'years' };
  if (scale === 'calendar' && origin.calendar) return { value: origin.calendar };
  return { value: roundTime(origin.value), direction: 'forwards', units: 'years' };
}

export type TimelineKind = 'regular' | 'dates' | 'heights';

export interface Timeline {
  id: string;
  name: string;
  /**
   * regular: `epochCount` epochs of the same `duration`, counted back from the origin (the most recent sample, unless one is set);
   * dates: transitions at the dates in `dates`, calendar dates or decimal years (needs dated tips);
   * heights: transitions at the times in `heights`, in years before the origin.
   */
  kind: TimelineKind;
  epochCount?: number;
  duration?: number;
  units?: TimeUnit;
  /** yyyy-MM-dd or decimal years. */
  dates?: string[];
  heights?: number[];
}

export interface ResolvedTimeline {
  id: string;
  name: string;
  /** The XML id of the `<epochs>` element written for the timeline. */
  epochsId: string;
  /** The XML id of the parameter that holds the transition times (heights in years, in increasing order). */
  timesId: string;
  /**
   * Transitions at or after the most recent sample, as heights (zero or negative), most recent last.
   * They come of counting back from an origin that is later than the most recent sample. No part of
   * the tree is after them, so they are not among `heights` and `epochs`, and models are not given them.
   */
  after: number[];
  /** Transition times in years before the most recent sample, in increasing order. */
  heights: number[];
  /** A label for each transition, in the same order. */
  transitions: string[];
  /** A label for each epoch, most recent first; one more than the transitions. */
  epochs: string[];
}

export interface TimelineResolution {
  timeline?: ResolvedTimeline;
  /** Reasons the timeline cannot be used; empty when `timeline` is present. */
  problems: string[];
}

/** Decimal places kept for times in years: 0.00001 of a year is about five minutes, so the hour is kept. */
export const TIME_DECIMAL_PLACES = 5;

/**
 * A time in years (a decimal year, an age or a height) as it is written to the BEAST file: with enough
 * decimal places to keep the hour, and no more.
 */
export function roundTime(value: number): number {
  return Number(value.toFixed(TIME_DECIMAL_PLACES));
}

const tidy = roundTime;

/**
 * Work out a timeline's transition times. `mostRecent` is the date of the most
 * recent sample in decimal years, or undefined when the tips are not dated.
 * `origin` is the date, not before it, that epochs of equal duration and times
 * before present are counted back from; the most recent sample when not given.
 * The heights worked out are always from the most recent sample, which is where
 * the height of the tree is zero.
 */
export function resolveTimeline(timeline: Timeline, mostRecent: number | undefined, origin?: number): TimelineResolution {
  const problems: string[] = [];
  let points: { height: number; label?: string }[] = [];
  // how long after the most recent sample the origin is
  const shift = origin !== undefined && mostRecent !== undefined ? origin - mostRecent : 0;

  if (timeline.kind === 'regular') {
    const count = timeline.epochCount;
    const duration = timeline.duration;
    const unit = TIME_UNITS[timeline.units ?? 'years'];
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 2) {
      problems.push('the number of epochs must be a whole number, 2 or more');
    } else if (count > 1000) {
      problems.push('the number of epochs must be at most 1000');
    }
    if (typeof duration !== 'number' || !Number.isFinite(duration) || duration <= 0) {
      problems.push('the duration of an epoch must be greater than 0');
    }
    if (!unit) problems.push(`unknown unit of time "${String(timeline.units)}"`);
    if (problems.length === 0) {
      for (let i = 1; i < (count as number); i++) points.push({ height: tidy(i * (duration as number) * unit.years - shift) });
    }
  } else if (timeline.kind === 'dates') {
    const dates = timeline.dates ?? [];
    if (mostRecent === undefined) {
      problems.push('transitions given as dates need the tips to be dated');
    } else if (dates.length === 0) {
      problems.push('add at least one transition date');
    } else {
      for (const text of dates) {
        const parsed = /^\d{4}-\d{1,2}$/.test(text.trim()) ? null : parseDate(text);
        if (!parsed) {
          problems.push(`"${text}" is not a date (use yyyy-MM-dd or a decimal year)`);
          continue;
        }
        const height = tidy(mostRecent - parsed.value);
        // with an origin, a date may be after the most recent sample, up to the origin
        if (origin === undefined && height <= 0) problems.push(`${text.trim()} is not before the most recent sample`);
        else if (origin !== undefined && tidy(origin - parsed.value) <= 0) problems.push(`${text.trim()} is not before the origin`);
        else points.push({ height, label: text.trim() });
      }
    }
  } else if (timeline.kind === 'heights') {
    const heights = timeline.heights ?? [];
    if (heights.length === 0) problems.push('add at least one transition time');
    for (const height of heights) {
      if (typeof height !== 'number' || !Number.isFinite(height) || height <= 0) {
        problems.push('transition times must be greater than 0');
        break;
      }
      points.push({ height: shift === 0 ? height : tidy(height - shift) });
    }
  } else {
    problems.push(`unknown kind of timeline "${String((timeline as Timeline).kind)}"`);
  }

  points = points.sort((a, b) => a.height - b.height);
  if (points.some((p, i) => i > 0 && p.height === points[i - 1].height)) {
    problems.push('two transitions are at the same time');
  }
  // transitions at or after the most recent sample are set aside: the tree has no part after them
  const after = points.filter((p) => p.height <= 0).map((p) => p.height);
  points = points.filter((p) => p.height > 0);
  if (problems.length === 0 && points.length === 0) {
    problems.push('every transition is at or after the most recent sample, so the whole tree is in one epoch');
  }
  if (problems.length > 0) return { problems };

  const transitions = points.map(
    (p) => p.label ?? (mostRecent === undefined ? `${p.height} years ago` : String(tidy(Number((mostRecent - p.height).toFixed(4))))),
  );
  const epochs = transitions.map((label, i) => (i === 0 ? `after ${label}` : `${label} to ${transitions[i - 1]}`));
  epochs.push(`before ${transitions[transitions.length - 1]}`);
  return {
    timeline: { id: timeline.id, name: timeline.name, epochsId: `${timeline.name}.epochs`, timesId: `${timeline.name}.epochs.times`, after, heights: points.map((p) => p.height), transitions, epochs },
    problems: [],
  };
}

/** A new timeline with sensible starting values and an unused id and name. */
export function newTimeline(existing: Timeline[], kind: TimelineKind = 'regular'): Timeline {
  let n = 1;
  while (existing.some((t) => t.id === `timeline-${n}` || t.name === `timeline${n}`)) n++;
  return { id: `timeline-${n}`, name: `timeline${n}`, kind, epochCount: 4, duration: 1, units: 'years', dates: [], heights: [] };
}

/** Whether the text is a calendar date with a day (yyyy-MM-dd, or with a one-digit month or day). */
function isCalendarDay(text: string): boolean {
  return /^\d{4}-\d{1,2}-\d{1,2}$/.test(text.trim());
}

/** A calendar date as BEAST reads it: yyyy-MM-dd with two digits for the month and the day. */
function padCalendarDay(text: string): string {
  const [year, month, day] = text.trim().split('-');
  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
}

/**
 * How a timeline is written as an `<epochs>` element:
 * regular: `epochCount`, `duration` and `units` attributes;
 * heights: a `transitionTimes` attribute of heights in years;
 * calendar: a `transitionTimes` attribute of calendar dates;
 * dates: `<date>` elements, counted back from `origin` (the date of the most recent sample).
 */
export type EpochsForm =
  | { form: 'regular'; epochCount: number; duration: number; units: TimeUnit; origin?: string }
  | { form: 'heights'; heights: number[]; origin?: string }
  | { form: 'calendar'; dates: string[] }
  | { form: 'dates'; dates: { value: string; calendar: boolean }[]; origin: string };

/**
 * The form in which to write a valid timeline. Transitions are written as they
 * were given where BEAST can place them against the dates of the taxa: dates
 * need the taxa to have dates that run forwards, so with time before present
 * they are written as times before the origin. When an origin is set, the
 * element is told of it, so that BEAST counts back from it and not from the
 * most recent sample.
 */
export function epochsForm(
  timeline: Timeline,
  resolved: ResolvedTimeline,
  scale: TimeScale,
  mostRecent: number | undefined,
  origin?: TimeOrigin,
): EpochsForm {
  const from = mostRecent === undefined ? undefined : origin;
  // the origin on the scale of the dates of the taxa
  const originText =
    from === undefined
      ? undefined
      : scale === 'age'
        ? '0'
        : scale === 'calendar' && from.calendar
          ? from.calendar
          : String(roundTime(from.value));
  // how long after the most recent sample the origin is
  const shift = from === undefined || mostRecent === undefined ? 0 : from.value - mostRecent;
  // Transitions after the most recent sample are left out, as BEAST takes none there. What is left of
  // epochs of equal duration is then written as the times of its transitions.
  if (timeline.kind === 'regular' && resolved.after.length === 0) {
    return {
      form: 'regular',
      epochCount: timeline.epochCount as number,
      duration: timeline.duration as number,
      units: timeline.units ?? 'years',
      ...(originText === undefined ? {} : { origin: originText }),
    };
  }
  if (timeline.kind === 'dates' && scale !== 'age' && mostRecent !== undefined) {
    // most recent first, as the epochs are numbered
    const dates = (timeline.dates ?? [])
      .map((text) => ({ text: text.trim(), value: (parseDate(text) as { value: number }).value }))
      .filter((d) => roundTime(mostRecent - d.value) > 0)
      .sort((a, b) => b.value - a.value);
    if (dates.every((d) => isCalendarDay(d.text))) {
      return { form: 'calendar', dates: dates.map((d) => padCalendarDay(d.text)) };
    }
    return {
      form: 'dates',
      dates: dates.map((d) =>
        isCalendarDay(d.text) ? { value: padCalendarDay(d.text), calendar: true } : { value: d.text, calendar: false },
      ),
      origin: originText ?? String(roundTime(mostRecent)),
    };
  }
  // times before the origin, which is the most recent sample when no origin is set
  let heights = resolved.heights;
  if (from !== undefined) {
    if (timeline.kind === 'regular') {
      heights = resolved.heights.map((h) => roundTime(h + shift));
    } else {
      // worked out from what was given, not from the heights, so as to round only once
      const given =
        timeline.kind === 'dates'
          ? (timeline.dates ?? []).map((text) => from.value - (parseDate(text) as { value: number }).value)
          : (timeline.heights ?? []);
      // only those before the most recent sample
      heights = given.map(roundTime).filter((h) => roundTime(h - shift) > 0).sort((a, b) => a - b);
    }
  }
  return { form: 'heights', heights, ...(originText === undefined ? {} : { origin: originText }) };
}

/**
 * How the date of a taxon is written in the BEAST file: the attributes of its
 * `<date>` element. With calendar dates, a date that was not given to the day
 * (a month, a year or a decimal year) is written as a decimal year.
 */
export function taxonDateAttributes(
  date: number,
  precision: DatePrecision | undefined,
  scale: TimeScale,
  mostRecent: number,
): { value: string | number; direction?: 'forwards' | 'backwards'; units?: 'years' } {
  if (scale === 'age') return { value: tidy(mostRecent - date), direction: 'backwards', units: 'years' };
  if (scale === 'calendar' && precision === 'day') return { value: formatCalendarDate(date) };
  return { value: roundTime(date), direction: 'forwards', units: 'years' };
}

/**
 * A timeline with its transitions given in another time scale: dates become
 * times before the most recent sample and back, and calendar dates become
 * decimal years and back. Timelines of equal epochs do not change, and nor do
 * transitions that cannot be converted (to or from times before the most
 * recent sample when the tips are not dated). `mostRecent` is the date that
 * times are counted back from: the origin, or the most recent sample.
 */
export function convertTimeline(timeline: Timeline, scale: TimeScale, mostRecent: number | undefined): Timeline {
  const asDate = (value: number): string =>
    scale === 'calendar' ? formatCalendarDate(value, true) : String(Number(value.toFixed(4)));
  if (timeline.kind === 'dates') {
    const dates = timeline.dates ?? [];
    const values = dates.map((text) => (/^\d{4}-\d{1,2}$/.test(text.trim()) ? null : parseDate(text)));
    if (scale === 'age') {
      if (mostRecent === undefined || values.some((v) => v === null)) return timeline;
      return { ...timeline, kind: 'heights', heights: values.map((v) => tidy(mostRecent - (v as { value: number }).value)) };
    }
    return {
      ...timeline,
      dates: dates.map((text, i) => {
        const parsed = values[i];
        if (!parsed || isCalendarDay(text) === (scale === 'calendar')) return text;
        return asDate(parsed.value);
      }),
    };
  }
  if (timeline.kind === 'heights' && scale !== 'age') {
    const heights = timeline.heights ?? [];
    if (mostRecent === undefined || heights.some((h) => typeof h !== 'number' || !Number.isFinite(h))) return timeline;
    return { ...timeline, kind: 'dates', dates: heights.map((h) => asDate(mostRecent - h)) };
  }
  return timeline;
}
