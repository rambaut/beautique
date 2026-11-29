<script lang="ts">
  import { dateColumns, formatCalendarDate, parseOrigin, TIME_SCALES, type DatePrecision, type TimeScale } from '@beautique/core';
  import { SvelteSet } from 'svelte/reactivity';
  import { app } from '../lib/state.svelte';
  import Info from '../lib/Info.svelte';

  const dates = $derived(app.doc.data.dates);
  const sample = $derived(app.labels[0] ?? '');
  const fields = $derived(dates.delimiter === '' ? [sample] : sample.split(dates.delimiter));
  const taxa = $derived(app.preview.taxa);
  const dated = $derived(taxa.filter((t) => t.date !== undefined));
  const scale = $derived(app.timeScale);
  /** The columns that give a taxon's date: as a calendar date, a decimal year, and years before the most recent sample. */
  type DateColumn = 'date' | 'year' | 'age';
  /** The column for the time scale in use. */
  const scaleColumn = $derived<DateColumn>(scale === 'calendar' ? 'date' : scale === 'decimal' ? 'year' : 'age');
  /**
   * The metadata columns that can be chosen for the dates: those whose values look like dates, and the
   * one chosen already whatever it holds. They go by the name of the column alone; where two tables
   * have a column of the same name, the name of the table is added to tell them apart.
   */
  const dateOptions = $derived.by(() => {
    const options = app.tables.flatMap((table) => {
      const plausible = new Set(dateColumns(table));
      return table.columns
        .filter((column) => plausible.has(column) || (dates.table === table.id && dates.column === column))
        .map((column) => ({ table, column, value: JSON.stringify([table.id, column]) }));
    });
    return options.map((option) => ({
      value: option.value,
      label: options.some((other) => other !== option && other.column === option.column) ? `${option.column} (${option.table.name})` : option.column,
    }));
  });
  /** The precision of the date of the most recent sample. */
  const mostRecentPrecision = $derived(dated.find((t) => t.date === range?.max)?.datePrecision);
  /** Why the origin as typed cannot be used, if it cannot. */
  const originProblem = $derived.by(() => {
    const { origin, problem } = parseOrigin(app.doc.timeOrigin);
    if (problem) return `The origin ${problem}`;
    if (origin && range && origin.value < range.max) return 'The origin cannot be before the most recent sample';
    return null;
  });
  /** A date as a calendar date, to the precision it was given: a day, a month or a year. */
  function calendar(date: number, precision: DatePrecision | undefined): string {
    const day = formatCalendarDate(date);
    return precision === 'month' ? day.slice(0, 7) : precision === 'year' ? day.slice(0, 4) : day;
  }
  const range = $derived(
    dated.length > 0
      ? { min: Math.min(...dated.map((t) => t.date as number)), max: Math.max(...dated.map((t) => t.date as number)) }
      : null,
  );
  // ---- the table of taxa: every taxon in the data, whether in the analysis or excluded from it ----
  type SortColumn = 'taxon' | DateColumn | 'precision' | 'use';
  const COLUMNS: { id: SortColumn; label: string; numeric?: boolean }[] = [
    { id: 'taxon', label: 'Taxon' },
    { id: 'date', label: 'Date', numeric: true },
    { id: 'year', label: 'Year', numeric: true },
    { id: 'age', label: 'Age', numeric: true },
    { id: 'precision', label: 'Precision' },
    { id: 'use', label: 'Status' },
  ];
  const PRECISION_ORDER = ['day', 'month', 'year', 'decimal'];
  let sort = $state<{ column: SortColumn; descending: boolean } | null>(null);
  let filter = $state('');
  /** The keys of the selected rows. */
  const picked = new SvelteSet<string>();
  /** Where a run selected with shift or by dragging starts. */
  let anchor: string | null = null;
  /** A drag over the rows: where it started and what was selected besides. */
  let drag: { from: number; base: string[] } | null = null;
  let pressed = false;

  const excludedKeys = $derived(new Set(app.preview.excluded.map((t) => t.key)));
  /** All the taxa, in the order of the data or as sorted. */
  const rows = $derived.by(() => {
    const all = [...app.preview.taxa, ...app.preview.excluded];
    // the order of the data: excluded taxa stay where they were
    const order = new Map(app.labels.map((label, i) => [label, i]));
    all.sort((a, b) => (order.get(a.label) ?? Infinity) - (order.get(b.label) ?? Infinity));
    if (!sort) return all;
    const { column, descending } = sort;
    const compare = (a: (typeof all)[number], b: (typeof all)[number]): number => {
      if (column === 'taxon') return a.id.localeCompare(b.id, undefined, { numeric: true });
      if (column === 'date' || column === 'year') return (a.date ?? -Infinity) - (b.date ?? -Infinity);
      // age runs the other way: the most recent first
      if (column === 'age') return (b.date ?? -Infinity) - (a.date ?? -Infinity);
      if (column === 'precision') {
        return PRECISION_ORDER.indexOf(a.datePrecision ?? '') - PRECISION_ORDER.indexOf(b.datePrecision ?? '');
      }
      return Number(excludedKeys.has(a.key)) - Number(excludedKeys.has(b.key));
    };
    // a stable sort, so that sorting by one column and then another orders ties by the first
    return all.sort((a, b) => (descending ? -compare(a, b) : compare(a, b)));
  });
  const pickedRows = $derived(rows.filter((t) => picked.has(t.key)));
  const toExclude = $derived(pickedRows.filter((t) => !excludedKeys.has(t.key)));
  const toInclude = $derived(pickedRows.filter((t) => excludedKeys.has(t.key)));

  /** Sort by a column; again for the other direction; a third time for the order of the data. */
  function sortBy(column: SortColumn): void {
    if (sort?.column !== column) sort = { column, descending: false };
    else sort = sort.descending ? null : { column, descending: true };
  }

  /** Select the taxa whose labels contain the text. */
  function pickMatching(): void {
    const text = filter.trim().toLowerCase();
    picked.clear();
    anchor = null;
    if (text === '') return;
    for (const taxon of rows) if (taxon.label.toLowerCase().includes(text)) picked.add(taxon.key);
  }

  function pickRange(from: number, to: number, base: string[]): void {
    picked.clear();
    for (const key of base) picked.add(key);
    for (const taxon of rows.slice(Math.min(from, to), Math.max(from, to) + 1)) picked.add(taxon.key);
  }

  /**
   * A click selects one row; with ctrl or cmd it adds or drops one; with shift it selects the run from
   * the row last clicked.
   */
  function pick(event: MouseEvent | KeyboardEvent, key: string): void {
    const index = rows.findIndex((t) => t.key === key);
    const from = anchor === null ? -1 : rows.findIndex((t) => t.key === anchor);
    if (event.shiftKey && from >= 0) {
      pickRange(from, index, event.metaKey || event.ctrlKey ? [...picked] : []);
      return;
    }
    if (event.metaKey || event.ctrlKey) {
      if (!picked.delete(key)) picked.add(key);
    } else {
      const only = picked.size === 1 && picked.has(key);
      picked.clear();
      if (!only) picked.add(key);
    }
    anchor = key;
  }

  /** Pressing on a row selects it and starts a drag, which selects the rows it passes over. */
  function press(event: PointerEvent, key: string): void {
    pressed = event.pointerType !== 'touch' && event.button === 0;
    if (!pressed) return;
    pick(event, key);
    if (!event.shiftKey) drag = { from: rows.findIndex((t) => t.key === key), base: [...picked].filter((k) => k !== key) };
  }

  function dragOver(key: string): void {
    if (drag) pickRange(drag.from, rows.findIndex((t) => t.key === key), drag.base);
  }

  /** A click that was not already dealt with as a press: a tap on a touch screen. */
  function clicked(event: MouseEvent, key: string): void {
    if (!pressed) pick(event, key);
  }

  function setExcluded(taxa: { key: string }[], exclude: boolean): void {
    app.setExcluded(taxa.map((t) => t.key), exclude);
  }
</script>

<svelte:window onpointerup={() => (drag = null)} onpointercancel={() => (drag = null)} />

<section class="card">
  <h2>Time scale</h2>
  <div class="field">
    <label for="time-scale">Times are given as</label>
    <Info about="the time scale">
      {TIME_SCALES[scale].help} This is how the transitions of the timelines are given, and how the sampling dates
      of the taxa are written in the BEAST file.
    </Info>
    <div class="control">
      <select id="time-scale" value={scale} onchange={(e) => app.setTimeScale(e.currentTarget.value as TimeScale)}>
        {#each Object.entries(TIME_SCALES) as [value, info] (value)}<option {value}>{info.label}</option>{/each}
      </select>
    </div>
  </div>
  <div class="field" class:invalid={originProblem !== null}>
    <label for="time-origin">Origin</label>
    <Info about="the origin">
      An optional date that stands as the present, in place of the date of the most recent sample. Ages are
      counted back from it, and so are the epochs of timelines. It is written to the BEAST file as a date at the
      top. It is a calendar date (yyyy-MM-dd) or a decimal year, and cannot be before the most recent sample.
    </Info>
    <div class="control">
      <input
        id="time-origin"
        type="text"
        value={app.doc.timeOrigin ?? ''}
        oninput={(e) => (app.doc.timeOrigin = e.currentTarget.value.trim() === '' ? undefined : e.currentTarget.value)}
        placeholder={range ? `most recent sample: ${calendar(range.max, mostRecentPrecision)}` : 'yyyy-MM-dd'}
        aria-invalid={originProblem !== null}
      />
    </div>
    {#if originProblem}<p class="message">{originProblem}</p>{/if}
  </div>
</section>

{#if app.alignments.length === 0}
  <section class="card"><p>Load sequence data first.</p></section>
{:else}
  <section class="card">
    <div class="field">
      <label for="date-mode">Tip dates</label>
      <div class="control">
        <select id="date-mode" bind:value={dates.mode}>
          <option value="none">Not dated</option>
          <option value="labelField">Read from the taxon label</option>
          {#if app.tables.length > 0}<option value="column">Read from a metadata column</option>{/if}
        </select>
        <button onclick={() => app.detectDates()}>Detect</button>
      </div>
    </div>
    {#if dates.mode === 'labelField'}
      <div class="field">
        <label for="date-delimiter">Label delimiter</label>
        <div class="control">
          <input id="date-delimiter" class="short" type="text" maxlength="1" bind:value={dates.delimiter} />
        </div>
      </div>
      <div class="field">
        <label for="date-field">Date field</label>
        <Info about="the date field">Dates may be yyyy-MM-dd, yyyy-MM, yyyy or a decimal year.</Info>
        <div class="control">
          <select id="date-field" value={dates.field} onchange={(e) => (dates.field = Number(e.currentTarget.value))}>
            <option value={-1}>Last field</option>
            {#each fields as text, i (i)}
              <option value={i}>Field {i + 1} (e.g. {text})</option>
            {/each}
          </select>
        </div>
      </div>
    {/if}
    {#if dates.mode === 'column'}
      <div class="field">
        <label for="date-column">Date column</label>
        <Info about="the date column">
          Only the metadata columns whose values look like dates are offered: yyyy-MM-dd, yyyy-MM, yyyy or a
          decimal year.
        </Info>
        <div class="control">
          <select
            id="date-column"
            value={dates.table && dates.column ? JSON.stringify([dates.table, dates.column]) : ''}
            onchange={(e) => {
              const [table, column] = JSON.parse(e.currentTarget.value || '["",""]') as [string, string];
              dates.table = table;
              dates.column = column;
            }}
          >
            <option value="">{dateOptions.length === 0 ? 'No column of dates' : 'Choose…'}</option>
            {#each dateOptions as option (option.value)}
              <option value={option.value}>{option.label}</option>
            {/each}
          </select>
        </div>
      </div>
    {/if}
    {#if dates.mode !== 'none'}
      {#if range}
        <p>
          {dated.length} of {taxa.length} taxa dated, from {range.min.toFixed(3)} to {range.max.toFixed(3)}
          (a span of {(range.max - range.min).toFixed(2)} years).
        </p>
      {/if}
    {/if}
  </section>

  <section class="card fill long taxa">
    <div class="control toolbar">
      <label for="taxa-filter">Select:</label>
      <input
        id="taxa-filter"
        type="search"
        aria-label="Select taxa containing"
        bind:value={filter}
        oninput={pickMatching}
        placeholder="part of a label"
      />
      <span class="help" aria-live="polite">{picked.size === 0 ? 'none selected' : `${picked.size} selected`}</span>
      <span class="spacer"></span>
      <button onclick={() => setExcluded(toExclude, true)} disabled={toExclude.length === 0} title="Leave the selected taxa out of the analysis">
        Exclude{toExclude.length > 0 ? ` ${toExclude.length}` : ''}
      </button>
      <button onclick={() => setExcluded(toInclude, false)} disabled={toInclude.length === 0} title="Bring the selected taxa back into the analysis">
        Include{toInclude.length > 0 ? ` ${toInclude.length}` : ''}
      </button>
      <Info about="excluding taxa">
        Excluded taxa are left out of the analysis: they are not in the lists of taxa in the other steps, and
        neither they nor their sequences and other data are written to the BEAST file. Click to select a taxon,
        drag or shift-click for a run and ctrl- or cmd-click for several. Click a column heading to sort by it. The
        highlighted heading is the form in which dates are written to the BEAST file, as set by the time scale above.
      </Info>
    </div>
    <div class="scroller">
      <table class="selectable rows">
        <thead>
          <tr>
            {#each COLUMNS as column (column.id)}
              <th
                class:num={column.numeric}
                class:written={column.id === scaleColumn}
                title={column.id === scaleColumn ? 'This is how dates are written in the BEAST file' : undefined}
                aria-sort={sort?.column === column.id ? (sort.descending ? 'descending' : 'ascending') : 'none'}
              >
                <button class="sort" onclick={() => sortBy(column.id)} title={`Sort by ${column.label.toLowerCase()}`}>
                  {column.label}<span class="arrow" aria-hidden="true"
                    >{sort?.column === column.id ? (sort.descending ? '▼' : '▲') : ''}</span
                  >
                </button>
              </th>
            {/each}
          </tr>
        </thead>
        <tbody>
          {#each rows as taxon (taxon.key)}
            {@const out = excludedKeys.has(taxon.key)}
            <!-- svelte-ignore a11y_click_events_have_key_events -->
            <tr
              class:selected={picked.has(taxon.key)}
              class:excluded={out}
              aria-selected={picked.has(taxon.key)}
              onpointerdown={(e) => press(e, taxon.key)}
              onpointerenter={() => dragOver(taxon.key)}
              onclick={(e) => clicked(e, taxon.key)}
            >
              <td class="mono name" title={taxon.id}>{taxon.id}</td>
              <td class="num">
                {taxon.date === undefined ? '' : calendar(taxon.date, taxon.datePrecision)}
              </td>
              <td class="num">{taxon.date === undefined ? '' : taxon.date.toFixed(4)}</td>
              <td class="num">
                {taxon.date === undefined || !range ? '' : Number(((app.present ?? range.max) - taxon.date).toFixed(4))}
              </td>
              <td>{taxon.datePrecision ?? ''}</td>
              <td>{out ? 'excluded' : ''}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    <p class="help">
      {taxa.length} taxa in the analysis{#if excludedKeys.size > 0}, {excludedKeys.size} excluded{/if}.
    </p>
  </section>
{/if}
