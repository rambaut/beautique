import { describe, expect, it } from 'vitest';
import { calendarTicks, numericTicks, parseDate } from '../src/index';

const at = (text: string): number => parseDate(text)!.value;

describe('calendarTicks', () => {
  it('marks years for a span of decades', () => {
    const axis = calendarTicks(1938.2, 2010, 8);
    expect(axis).toMatchObject({ unit: 'year', step: 10 });
    expect(axis.ticks.map((t) => t.label)).toEqual(['1940', '1950', '1960', '1970', '1980', '1990', '2000', '2010']);
    expect(axis.ticks.every((t) => t.group === undefined)).toBe(true);
  });

  it('marks single years for a span of a few years', () => {
    const axis = calendarTicks(2014.3, 2020.1);
    expect(axis).toMatchObject({ unit: 'year', step: 1 });
    expect(axis.ticks.map((t) => t.value)).toEqual([2015, 2016, 2017, 2018, 2019, 2020]);
  });

  it('marks months, and names the year at January and at the first tick', () => {
    const axis = calendarTicks(at('2019-10-20'), at('2020-04-10'));
    expect(axis).toMatchObject({ unit: 'month', step: 1 });
    expect(axis.ticks.map((t) => t.label)).toEqual(['Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr']);
    expect(axis.ticks.map((t) => t.group)).toEqual(['2019', undefined, '2020', undefined, undefined, undefined]);
    expect(axis.ticks[2].value).toBe(2020);
    expect(axis.ticks[3].value).toBeCloseTo(at('2020-02-01'), 10);
  });

  it('marks every third month for a span of a couple of years', () => {
    const axis = calendarTicks(at('2019-02-01'), at('2020-12-31'));
    expect(axis).toMatchObject({ unit: 'month', step: 3 });
    expect(axis.ticks.map((t) => t.label)).toEqual(['Apr', 'Jul', 'Oct', 'Jan', 'Apr', 'Jul', 'Oct']);
  });

  it('marks days, and names the month at its first day and at the first tick', () => {
    const axis = calendarTicks(at('2020-02-26'), at('2020-03-03'));
    expect(axis).toMatchObject({ unit: 'day', step: 1 });
    expect(axis.ticks.map((t) => t.label)).toEqual(['26', '27', '28', '29', '1', '2', '3']);
    expect(axis.ticks.map((t) => t.group)).toEqual(['Feb 2020', undefined, undefined, undefined, 'Mar 2020', undefined, undefined]);
  });

  it('marks weeks from the first of each month for a span of a couple of months', () => {
    const axis = calendarTicks(at('2020-03-05'), at('2020-04-20'));
    expect(axis).toMatchObject({ unit: 'day', step: 7 });
    expect(axis.ticks.map((t) => t.label)).toEqual(['8', '15', '22', '1', '8', '15']);
    expect(axis.ticks.map((t) => t.group)).toEqual(['Mar 2020', undefined, undefined, 'Apr 2020', undefined, undefined]);
  });
});

describe('numericTicks', () => {
  it('uses round numbers', () => {
    expect(numericTicks(0, 69).map((t) => t.label)).toEqual(['0', '10', '20', '30', '40', '50', '60']);
    expect(numericTicks(0, 1.3).map((t) => t.label)).toEqual(['0.0', '0.2', '0.4', '0.6', '0.8', '1.0', '1.2']);
    expect(numericTicks(2014.2, 2015.1).map((t) => t.label)).toEqual(['2014.2', '2014.4', '2014.6', '2014.8', '2015.0']);
    expect(numericTicks(0, 0.03).map((t) => t.value)).toEqual([0, 0.005, 0.01, 0.015, 0.02, 0.025, 0.03]);
  });
});
