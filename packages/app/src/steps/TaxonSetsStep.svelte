<script lang="ts">
  import { nameProblem, newTaxonSet } from '@beautique/core';
  import { tick } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import { app } from '../lib/state.svelte';
  import Info from '../lib/Info.svelte';

  const LIMIT = 400;
  let selectedId = $state<string | null>(null);
  /** The text that selects taxa in each list: those not in the set, and those in it. */
  let filterOutside = $state('');
  let filterInside = $state('');

  const sets = $derived(app.taxonSets);
  const selected = $derived(sets.find((s) => s.id === selectedId) ?? sets[0]);
  const taxa = $derived(app.preview.taxa);
  const members = $derived(new Set(selected?.taxa ?? []));
  const outside = $derived(taxa.filter((t) => !members.has(t.key)));
  const inside = $derived(taxa.filter((t) => members.has(t.key)));
  /** The keys of the taxa picked in the two lists, to be added to the set or removed from it. */
  const picked = new SvelteSet<string>();
  const pickedOutside = $derived(outside.filter((t) => picked.has(t.key)));
  const pickedInside = $derived(inside.filter((t) => picked.has(t.key)));
  /** Where a range picked with shift starts: the taxon last clicked. */
  let anchor: string | null = null;
  let picker = $state<HTMLElement>();
  const problem = $derived(
    selected ? nameProblem(selected.name, sets.filter((s) => s !== selected).map((s) => s.name)) : null,
  );

  function add(): void {
    const set = newTaxonSet(sets);
    sets.push(set);
    show(set.id);
  }

  function remove(id: string): void {
    const index = sets.findIndex((s) => s.id === id);
    if (index >= 0) sets.splice(index, 1);
    show(null);
  }

  function include(keys: string[]): void {
    if (selected) selected.taxa = [...new Set([...selected.taxa, ...keys])];
  }

  function exclude(keys: string[]): void {
    const gone = new Set(keys);
    if (selected) selected.taxa = selected.taxa.filter((k) => !gone.has(k));
  }

  /** Show a taxon set, with nothing picked. */
  function show(id: string | null): void {
    selectedId = id;
    filterOutside = '';
    filterInside = '';
    picked.clear();
    anchor = null;
  }

  /**
   * Pick the taxa of one list whose labels contain the text typed above it, in place of what was picked
   * in either list, and bring the first of them into view.
   */
  async function pickMatching(side: 'outside' | 'inside'): Promise<void> {
    const list = side === 'outside' ? outside : inside;
    const text = (side === 'outside' ? filterOutside : filterInside).trim().toLowerCase();
    // only one list has a selection at a time
    picked.clear();
    anchor = null;
    clearOtherFilter(side);
    if (text === '') return;
    for (const taxon of list) if (taxon.label.toLowerCase().includes(text)) picked.add(taxon.key);
    await tick();
    picker
      ?.querySelector(`ul.${side}`)
      ?.querySelector('button[aria-pressed="true"]')
      ?.scrollIntoView({ block: 'nearest' });
  }

  /** Empty the box above the other list, when this list is the one being selected in. */
  function clearOtherFilter(side: 'outside' | 'inside'): void {
    if (side === 'outside') filterInside = '';
    else filterOutside = '';
  }

  /**
   * A click picks one taxon; with ctrl or cmd it adds or drops one from what is picked; with shift it
   * picks the run from the taxon last clicked, in the same list.
   */
  function pick(event: MouseEvent | PointerEvent, key: string, list: { key: string }[], side: 'outside' | 'inside'): void {
    const keys = list.map((t) => t.key);
    // only one list has a selection at a time: picking in this one drops what was picked in the other
    const here = new Set(keys);
    for (const k of [...picked]) if (!here.has(k)) picked.delete(k);
    clearOtherFilter(side);
    const from = anchor === null ? -1 : keys.indexOf(anchor);
    if (event.shiftKey && from >= 0) {
      const to = keys.indexOf(key);
      if (!event.metaKey && !event.ctrlKey) picked.clear();
      for (const k of keys.slice(Math.min(from, to), Math.max(from, to) + 1)) picked.add(k);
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

  type Side = 'outside' | 'inside';
  /** A drag over a list: where it started, where it has reached, and what was picked besides. */
  let drag: { side: Side; keys: string[]; from: number; to: number; base: string[] } | null = null;
  /** Whether the last press on a taxon was dealt with as it went down (a mouse or pen, not a touch). */
  let pressed = false;
  let pointerY = 0;
  let scrolling: { timer: ReturnType<typeof setInterval>; direction: number } | null = null;

  /**
   * Pressing on a taxon picks it, as a click does, and starts a drag: the taxa from there to wherever
   * the pointer goes in that list are picked. A touch is left to scroll the list and to pick with a tap.
   */
  function press(event: PointerEvent, key: string, list: { key: string }[], side: Side): void {
    pressed = event.pointerType !== 'touch' && event.button === 0;
    if (!pressed) return;
    pick(event, key, list, side);
    if (event.shiftKey) return;
    const keys = list.map((t) => t.key);
    const from = keys.indexOf(key);
    drag = { side, keys, from, to: from, base: [...picked].filter((k) => k !== key) };
  }

  /** A click that was not already dealt with as a press: from the keyboard, or a tap. */
  function clicked(event: MouseEvent, key: string, list: { key: string }[], side: Side): void {
    if (event.detail !== 0 && pressed) return;
    pick(event, key, list, side);
  }

  /** Pick the taxa from where the drag started to the one level with the pointer. */
  function dragTo(): void {
    const list = drag && picker?.querySelector<HTMLElement>(`ul.${drag.side}`);
    if (!drag || !list) return;
    const box = list.getBoundingClientRect();
    const y = Math.min(box.bottom - 3, Math.max(box.top + 3, pointerY));
    const under = document.elementFromPoint(box.left + box.width / 2, y)?.closest<HTMLElement>('button[data-key]');
    const to = under?.dataset.key === undefined ? -1 : drag.keys.indexOf(under.dataset.key);
    if (to < 0 || to === drag.to) return;
    drag.to = to;
    picked.clear();
    for (const k of drag.base) picked.add(k);
    for (const k of drag.keys.slice(Math.min(drag.from, to), Math.max(drag.from, to) + 1)) picked.add(k);
  }

  /** Follow the pointer during a drag, and scroll the list while the pointer is above or below it. */
  function dragMove(event: PointerEvent): void {
    if (!drag) return;
    pointerY = event.clientY;
    dragTo();
    const list = picker?.querySelector<HTMLElement>(`ul.${drag.side}`);
    if (!list) return;
    const box = list.getBoundingClientRect();
    const direction = pointerY < box.top ? -1 : pointerY > box.bottom ? 1 : 0;
    if (scrolling && scrolling.direction !== direction) stopScrolling();
    if (direction !== 0 && !scrolling) {
      const timer = setInterval(() => {
        list.scrollTop += direction * 14;
        dragTo();
      }, 40);
      scrolling = { timer, direction };
    }
  }

  function stopScrolling(): void {
    if (scrolling) clearInterval(scrolling.timer);
    scrolling = null;
  }

  function dragEnd(): void {
    drag = null;
    stopScrolling();
  }
</script>

<svelte:window onpointermove={dragMove} onpointerup={dragEnd} onpointercancel={dragEnd} />

{#if app.alignments.length === 0}
  <section class="card"><p>Load sequence data first.</p></section>
{:else}
  <!-- the step fits the window: the lists of taxa take the height that is left -->
  <div class="fit">
  <section class="card">
    <Info corner about="taxon sets">
      A taxon set is a named group of taxa. Each set has the time of its most recent common ancestor logged, and
      can be given its own clock rate in the Clock step.
    </Info>
    {#if sets.length > 0}
      <table class="selectable">
        <thead><tr><th>Name</th><th class="num">Taxa</th><th>Clade</th><th class="action"></th></tr></thead>
        <tbody>
          {#each sets as set (set.id)}
            <!-- the whole row selects; the name is a button, for the keyboard -->
            <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
            <tr class:selected={set === selected} onclick={() => show(set.id)}>
              <td><button class="link" onclick={() => show(set.id)}>{set.name || '(no name)'}</button></td>
              <td class="num">{set.taxa.length}</td>
              <td>{set.monophyletic ? 'constrained' : ''}</td>
              <td class="action" onclick={(e) => e.stopPropagation()}><button onclick={() => remove(set.id)} aria-label={`Delete ${set.name}`}>Delete</button></td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
    <p><button class="primary" onclick={add}>New taxon set</button></p>
  </section>

  {#if selected}
    <section class="card wide editor">
      <!--><h3>{selected.name}</h3><-->
      <div class="field" class:invalid={problem !== null}>
        <div class="control">
          <label for="set-name">Name: </label>
          <input id="set-name" type="text" bind:value={selected.name} aria-invalid={problem !== null} />
        </div>
        {#if problem}<p class="message">The taxon set {problem}</p>{/if}
      </div>
      <div class="field">
        <label class="check">
          <input
            type="checkbox"
            checked={selected.monophyletic === true}
            onchange={(e) => (selected.monophyletic = e.currentTarget.checked || undefined)}
          />
          Constrain to be a clade (monophyletic)
        </label>
      </div>
      <div class="picker" bind:this={picker}>
        <div>
          <div class="control">
            <label for="set-filter-outside">Select:</label>
            <input
              id="set-filter-outside"
              type="search"
              aria-label="Select taxa not in the set containing"
              bind:value={filterOutside}
              onfocus={() => clearOtherFilter('outside')}
              oninput={() => pickMatching('outside')}
              placeholder="part of a label"
            />
          </div>
          <ul class="outside" aria-label="Taxa not in the set">
            {#each outside.slice(0, LIMIT) as taxon (taxon.key)}
              <li>
                <button
                  class="mono"
                  aria-pressed={picked.has(taxon.key)}
                  title={taxon.label}
                  data-key={taxon.key}
                  onpointerdown={(e) => press(e, taxon.key, outside, 'outside')}
                  onclick={(e) => clicked(e, taxon.key, outside, 'outside')}
                  ondblclick={() => include([taxon.key])}>{taxon.label}</button
                >
              </li>
            {/each}
          </ul>
          <h3>Count: <span class="help">{outside.length}</span></h3>

          {#if outside.length > LIMIT}<p class="help">Showing the first {LIMIT} of {outside.length}.</p>{/if}
        </div>
        <div class="between">
          <span class="help" aria-live="polite">{picked.size === 0 ? 'none selected' : `${picked.size} selected`}</span>
          <div class="moves">
          <button
            onclick={() => include(pickedOutside.map((t) => t.key))}
            disabled={pickedOutside.length === 0}
            title="Add the selected taxa to the set"
          >
            Add{pickedOutside.length > 0 ? ` ${pickedOutside.length}` : ''} →
          </button>
          <button
            onclick={() => exclude(pickedInside.map((t) => t.key))}
            disabled={pickedInside.length === 0}
            title="Remove the selected taxa from the set"
          >
            ← Remove{pickedInside.length > 0 ? ` ${pickedInside.length}` : ''}
          </button>
          </div>
        </div>
        <div>
          <div class="control">
            <label for="set-filter-inside">Select:</label>
            <input
              id="set-filter-inside"
              type="search"
              aria-label="Select taxa in the set containing"
              bind:value={filterInside}
              onfocus={() => clearOtherFilter('inside')}
              oninput={() => pickMatching('inside')}
              placeholder="part of a label"
            />
          </div>
          <ul class="inside" aria-label="Taxa in the set">
            {#each inside.slice(0, LIMIT) as taxon (taxon.key)}
              <li>
                <button
                  class="mono"
                  aria-pressed={picked.has(taxon.key)}
                  title={taxon.label}
                  data-key={taxon.key}
                  onpointerdown={(e) => press(e, taxon.key, inside, 'inside')}
                  onclick={(e) => clicked(e, taxon.key, inside, 'inside')}
                  ondblclick={() => exclude([taxon.key])}>{taxon.label}</button
                >
              </li>
            {/each}
          </ul>
          <h3>Count: <span class="help">{inside.length}</span></h3>
          {#if inside.length > LIMIT}<p class="help">Showing the first {LIMIT} of {inside.length}.</p>{/if}
        </div>
      </div>
      <!--><p class="help">
        Click to select a taxon, drag or shift-click for a run and ctrl- or cmd-click for several. Double-click moves one.
      </p><-->
    </section>
  {/if}
  </div>
{/if}
