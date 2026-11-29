<script lang="ts">
  import {
    nameProblem,
    newTimeline,
    resolveTimeline,
    TIME_SCALES,
    TIME_UNITS,
    type TimelineKind,
  } from '@beautique/core';
  import { app } from '../lib/state.svelte';
  import Info from '../lib/Info.svelte';
  import TimelineChart from '../lib/TimelineChart.svelte';

  const KIND_LABELS: Record<TimelineKind, string> = {
    regular: 'Epochs of equal duration',
    dates: 'Transitions at dates',
    heights: 'Transitions at times before the most recent sample',
  };

  let selectedId = $state<string | null>(null);

  const timelines = $derived(app.timelines);
  const selected = $derived(timelines.find((t) => t.id === selectedId) ?? timelines[0]);
  const mostRecent = $derived(app.mostRecent);
  const scale = $derived(app.timeScale);
  /** The way to give transitions that goes with the time scale. */
  const transitionKind = $derived<TimelineKind>(scale === 'age' ? 'heights' : 'dates');
  /** Equal epochs, transitions in the time scale, and the timeline's own kind if it is neither. */
  const kinds = $derived(
    (['regular', 'dates', 'heights'] as TimelineKind[])
      .filter((kind) => kind === 'regular' || kind === transitionKind || kind === selected?.kind)
      .map((kind) => ({
        value: kind,
        label:
          kind === 'dates' && kind === transitionKind
            ? scale === 'calendar'
              ? 'Transitions at calendar dates'
              : 'Transitions at decimal years'
            : KIND_LABELS[kind],
      })),
  );
  const resolution = $derived(selected ? resolveTimeline($state.snapshot(selected), mostRecent, app.origin) : null);
  const problem = $derived(
    selected ? nameProblem(selected.name, timelines.filter((t) => t !== selected).map((t) => t.name)) : null,
  );

  /**
   * How many tips fall in each epoch of the timeline being edited, most recent epoch first. A tip is in
   * the epoch that starts at or before it: one sampled exactly at a transition is in the more recent of
   * the two epochs. Tips without dates are all at the present, in the first epoch.
   */
  const tipCounts = $derived.by(() => {
    const heights = resolution?.timeline?.heights ?? [];
    const counts = new Array<number>(heights.length + 1).fill(0);
    for (const taxon of app.preview.taxa) {
      const height = mostRecent === undefined || taxon.date === undefined ? 0 : mostRecent - taxon.date;
      // the first transition that is older than the tip marks the end of its epoch
      const epoch = heights.findIndex((transition) => height < transition);
      counts[epoch < 0 ? heights.length : epoch]++;
    }
    return counts;
  });

  /** The sampling dates of the tips, for the picture. */
  const sampleDates = $derived(mostRecent === undefined ? [] : app.preview.taxa.map((t) => t.date as number));

  function add(): void {
    const timeline = newTimeline(timelines, mostRecent === undefined && scale === 'age' ? 'heights' : 'regular');
    timelines.push(timeline);
    selectedId = timeline.id;
  }

  function remove(id: string): void {
    const index = timelines.findIndex((t) => t.id === id);
    if (index >= 0) timelines.splice(index, 1);
    selectedId = null;
  }

  function describe(id: string): string {
    const timeline = timelines.find((t) => t.id === id);
    const resolved = timeline && resolveTimeline($state.snapshot(timeline), mostRecent, app.origin).timeline;
    if (!resolved) return 'not complete';
    const unused = resolved.after.length;
    return `${resolved.epochs.length} epochs${unused > 0 ? ` (${unused} ${unused === 1 ? 'transition' : 'transitions'} after the most recent tip not used)` : ''}`;
  }
</script>

<section class="card">
  <Info corner about="timelines">
    A timeline divides time into epochs. Models that change through time, such as local clocks in epochs and
    birth-death-sampling in epochs, each use one. Several models can share a timeline.
  </Info>
  {#if timelines.length > 0}
    <table class="selectable">
      <thead><tr><th>Name</th><th>Epochs</th><th class="action"></th></tr></thead>
      <tbody>
        {#each timelines as timeline (timeline.id)}
          <!-- the whole row selects; the name is a button, for the keyboard -->
          <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
          <tr class:selected={timeline === selected} onclick={() => (selectedId = timeline.id)}>
            <td><button class="link" onclick={() => (selectedId = timeline.id)}>{timeline.name || '(no name)'}</button></td>
            <td>{describe(timeline.id)}</td>
            <td class="action" onclick={(e) => e.stopPropagation()}><button onclick={() => remove(timeline.id)} aria-label={`Remove ${timeline.name}`}>Remove</button></td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
  <p><button class="primary" onclick={add}>Add timeline</button></p>
  <p class="help">
    Times are given as {TIME_SCALES[scale].label.toLowerCase()}; this is chosen in the
    <button class="link" onclick={() => (app.step = 'dates')}>Taxa and dates</button> step.
  </p>
</section>

{#if selected}
  <!-- the settings of the timeline being edited -->
  <section class="card wide">
    <!--><h2>Edit “{selected.name}”</h2><-->
    <div class="field" class:invalid={problem !== null}>
      <label for="timeline-name">Name</label>
      <div class="control">
        <input id="timeline-name" type="text" bind:value={selected.name} aria-invalid={problem !== null} />
      </div>
      {#if problem}<p class="message">The timeline {problem}</p>{/if}
    </div>
    <div class="field">
      <label for="timeline-kind">Epochs are given as</label>
      <div class="control">
        <select id="timeline-kind" bind:value={selected.kind}>
          {#each kinds as kind (kind.value)}<option value={kind.value}>{kind.label}</option>{/each}
        </select>
      </div>
    </div>

    {#if selected.kind === 'regular'}
      <div class="field">
        <label for="timeline-count">Number of epochs</label>
        <Info about="the number of epochs">Counting the oldest epoch, which has no end.</Info>
        <div class="control">
          <input id="timeline-count" type="number" min="2" step="1" bind:value={selected.epochCount} />
        </div>
      </div>
      <div class="field">
        <label for="timeline-duration">Duration of each epoch</label>
        <Info about="the duration">
          Epochs are counted back from the origin of the time scale if one is set in the Taxa and dates step, and
          from the most recent sample if not.
        </Info>
        <div class="control">
          <input id="timeline-duration" type="number" min="0" step="any" bind:value={selected.duration} />
          <select aria-label="Units of the duration" bind:value={selected.units}>
            {#each Object.entries(TIME_UNITS) as [unit, info] (unit)}<option value={unit}>{info.label}</option>{/each}
          </select>
        </div>
      </div>
    {:else if selected.kind === 'dates'}
      <fieldset class="checks">
        <legend>
          Transition dates
          <Info about="transition dates">
            {#if scale === 'calendar'}A date is yyyy-MM-dd{:else if scale === 'decimal'}A date is a decimal year, such as
              2020.5{:else}A date is yyyy-MM-dd or a decimal year{/if}, and must be before the most recent sample.
          </Info>
        </legend>
        {#each selected.dates ?? [] as _, i (i)}
          <div class="control">
            <input
              type="text"
              aria-label={`Transition date ${i + 1}`}
              placeholder={scale === 'decimal' ? '2020.5' : 'yyyy-MM-dd'}
              bind:value={(selected.dates as string[])[i]}
            />
            <button onclick={() => selected.dates?.splice(i, 1)} aria-label={`Remove transition date ${i + 1}`}>Remove</button>
          </div>
        {/each}
        <p><button onclick={() => (selected.dates = [...(selected.dates ?? []), ''])}>Add a date</button></p>
      </fieldset>
    {:else}
      <fieldset class="checks">
        <legend>Transition times, in years before the most recent sample</legend>
        {#each selected.heights ?? [] as _, i (i)}
          <div class="control">
            <input
              type="number"
              min="0"
              step="any"
              aria-label={`Transition time ${i + 1}`}
              bind:value={(selected.heights as number[])[i]}
            />
            <button onclick={() => selected.heights?.splice(i, 1)} aria-label={`Remove transition time ${i + 1}`}>Remove</button>
          </div>
        {/each}
        <p><button onclick={() => (selected.heights = [...(selected.heights ?? []), 1])}>Add a time</button></p>
      </fieldset>
    {/if}

    {#if resolution && resolution.problems.length > 0}
      <ul class="issues">
        {#each resolution.problems as text (text)}<li class="error">{text.charAt(0).toUpperCase() + text.slice(1)}</li>{/each}
      </ul>
    {/if}
  </section>

  <!-- the picture of the timeline, and under it the table of its epochs, which scrolls if it is long -->
  <section class="card wide fill long stack">
    <TimelineChart
      timeline={resolution?.timeline}
      dated={selected.kind === 'dates'}
      tipDates={sampleDates}
      {mostRecent}
      origin={app.origin}
      {scale}
    />
    {#if resolution?.timeline}
      {@const resolved = resolution.timeline}
      <div class="scroller">
        <table>
          <thead><tr><th class="num">Epoch</th><th>Covers</th><th class="num">From (years ago)</th><th class="num">To (years ago)</th><th class="num">Tips</th></tr></thead>
          <tbody>
            {#each resolved.epochs.slice(0, 50) as label, i (i)}
              <tr>
                <td class="num">{i + 1}</td>
                <td>{label}</td>
                <td class="num">{i === 0 ? 0 : Number(resolved.heights[i - 1].toFixed(4))}</td>
                <td class="num">{i < resolved.heights.length ? Number(resolved.heights[i].toFixed(4)) : '∞'}</td>
                <td class="num">{tipCounts[i] ?? 0}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      {#if resolved.after.length > 0}
        <p class="help">
          {resolved.after.length === 1 ? 'One transition is' : `${resolved.after.length} transitions are`} after the most
          recent tip, where there is no tree. {resolved.after.length === 1 ? 'It is' : 'They are'} shown dashed and left
          out of the analysis, so epoch 1 is the most recent epoch that the tree reaches.
        </p>
      {/if}
      {#if resolved.epochs.length > 50}<p class="help">Showing the first 50 of {resolved.epochs.length} epochs.</p>{/if}
    {/if}
  </section>
{/if}
