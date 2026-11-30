<script lang="ts">
  import {
    canSplitByCodon,
    countSites,
    linkPartition,
    nameProblem,
    partitionRows,
    renamePartitionRow,
    setCodonLinks,
    setInstanceModule,
    setRowCodonScheme,
    setRowSiteHeterogeneity,
    unlinkPartition,
    type CodonLinks,
    type CodonScheme,
    type PartitionRow,
    type SiteRange,
  } from '@beautique/core';
  import InstanceCard from '../lib/InstanceCard.svelte';
  import { app, registry } from '../lib/state.svelte';
  import Info from '../lib/Info.svelte';

  const UNLINK = '__unlink__';
  const SCHEMES: { value: CodonScheme; label: string; short: string }[] = [
    { value: 'none', label: 'Off', short: 'Off' },
    { value: '12+3', label: '2 partitions: positions (1 + 2), 3', short: '(1 + 2), 3' },
    { value: '1+2+3', label: '3 partitions: positions 1, 2, 3', short: '1, 2, 3' },
  ];
  /** What can be unlinked across codon positions, as BEAUti puts it. */
  const UNLINKS: { key: keyof CodonLinks; label: string }[] = [
    { key: 'substitution', label: 'Unlink substitution rate parameters across codon positions' },
    { key: 'heterogeneity', label: 'Unlink rate heterogeneity model across codon positions' },
    { key: 'frequencies', label: 'Unlink base frequencies across codon positions' },
  ];

  let selectedId = $state<string | null>(null);

  /** The partitions as they are shown: one for each file or character set, split by codon position or not. */
  const rows = $derived(partitionRows(app.doc));
  const selected = $derived(rows.find((r) => r.id === selectedId) ?? rows[0]);
  /** The partition of the document that holds the models of the selected row. */
  const lead = $derived(selected?.partitions[0]);

  /** Why the name of the selected partition will not do, if it will not. Names begin the ids in the BEAST file. */
  const problem = $derived(
    selected && rows.length > 1 ? nameProblem(selected.name, rows.filter((r) => r !== selected).map((r) => r.name)) : null,
  );

  function describeSites(sites: SiteRange[] | undefined): string {
    if (!sites || sites.length === 0) return 'All sites';
    return sites
      .map((r) => {
        const from = r.from ?? 1;
        const span = r.to === from ? `${from}` : `${from}–${r.to ?? 'end'}`;
        return r.every && r.every > 1 ? `${span} by ${r.every}` : span;
      })
      .join(', ');
  }

  function siteCount(row: PartitionRow): number {
    const alignment = app.alignments.find((a) => a.id === row.alignment);
    return countSites(row.sites, alignment?.sequences[0]?.sequence.length ?? 0);
  }

  const labelOf = (instanceId: string | null): string => {
    const instance = app.doc.components.find((c) => c.id === instanceId);
    return instance ? (registry.get(instance.module)?.label ?? instance.module) : '';
  };

  /** The substitution model of a row, with its model of rate heterogeneity: "HKY + Gamma". */
  function modelOf(row: PartitionRow): string {
    const heterogeneity = labelOf(row.partitions[0].siteHeterogeneity);
    return labelOf(row.partitions[0].substitution) + (heterogeneity ? ` + ${heterogeneity}` : '');
  }

  /** The rows that have the same substitution model as this one, by sharing it. */
  const sharing = (row: PartitionRow): PartitionRow[] =>
    rows.filter((r) => r !== row && r.partitions[0].substitution === row.partitions[0].substitution);

  /** The models a row could use: its own, and those of the other rows that are not split by codon position. */
  function substitutionChoices(row: PartitionRow): { id: string; label: string }[] {
    const candidates = rows.filter((r) => r === row || r.scheme === 'none');
    const ids = [...new Set(candidates.map((r) => r.partitions[0].substitution))];
    return ids.map((id) => {
      const users = candidates.filter((r) => r.partitions[0].substitution === id);
      return { id, label: `${modelOf(users[0])}${ids.length > 1 ? ` (${users.map((r) => r.name).join(', ')})` : ''}` };
    });
  }

  function relinkSubstitution(row: PartitionRow, value: string): void {
    if (value === UNLINK) unlinkPartition(app.doc, row.partitions[0].id, 'substitution');
    else linkPartition(app.doc, row.partitions[0].id, 'substitution', value);
  }

</script>

{#if app.alignments.length === 0}
  <section class="card"><p>Load sequence data first.</p></section>
{:else}
  <section class="card wide">
    <Info corner about="partitions">
      There is a partition for each sequence file, and for each character set of a NEXUS file. Select one to
      choose its substitution model below. Partitions that share a substitution model estimate one set of
      parameters for it; choose "Separate copy" to give a partition its own. The clock is chosen in the Clock step.
    </Info>
    <div class="table-scroll">
      <table class="selectable">
        <thead>
          <tr>
            <th>Partition</th><th class="num">Sites</th><th>Codon positions</th><th>Substitution model</th>
          </tr>
        </thead>
        <tbody>
          {#each rows as row (row.id)}
            <!-- the whole row selects; the name is a button, for the keyboard -->
            <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
            <tr class:selected={row === selected} onclick={() => (selectedId = row.id)}>
              <td class="truncate" title={row.name}>
                <button class="link" onclick={() => (selectedId = row.id)}>{row.name || '(no name)'}</button>
              </td>
              <td class="num" title={describeSites(row.sites)}>{siteCount(row)}</td>
              <td class="nowrap">{SCHEMES.find((s) => s.value === row.scheme)?.short}</td>
              <td>
                {#if row.scheme === 'none' && (substitutionChoices(row).length > 1 || sharing(row).length > 0)}
                  <select
                    aria-label={`Substitution model for ${row.name}`}
                    value={row.partitions[0].substitution}
                    onchange={(e) => relinkSubstitution(row, e.currentTarget.value)}
                  >
                    {#each substitutionChoices(row) as choice (choice.id)}<option value={choice.id}>{choice.label}</option>{/each}
                    {#if sharing(row).length > 0}<option value={UNLINK}>Separate copy</option>{/if}
                  </select>
                {:else}
                  {modelOf(row)}
                {/if}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </section>

  {#if selected && lead}
    <!-- the models of the selected partition -->
    <section class="card wide partition-options" aria-label={`Models for ${selected.name}`}>
      {#if rows.length > 1}
        <!-- with more than one partition, each has a name to tell it by, which can be changed -->
        <div class="field" class:invalid={problem !== null}>
          <label for="partition-name">Name</label>
          <Info about="the name of the partition">
            The name tells the partitions apart. It begins the names of the partition's parameters in the BEAST
            file and in the log, such as {selected.name || 'name'}.kappa.
          </Info>
          <div class="control">
            <input
              id="partition-name"
              type="text"
              value={selected.name}
              oninput={(e) => renamePartitionRow(app.doc, selected.id, e.currentTarget.value)}
              aria-invalid={problem !== null}
            />
          </div>
          {#if problem}<p class="message">The partition {problem}</p>{/if}
        </div>
      {/if}
      {#if sharing(selected).length > 0}
        <p class="help">
          This substitution model is shared with {sharing(selected).map((r) => r.name).join(', ')}: changes here are
          changes for {sharing(selected).length === 1 ? 'both' : 'all of them'}.
        </p>
      {/if}
      <InstanceCard
        nested
        kind="substitution"
        instanceId={lead.substitution}
        onmodule={(moduleId) => moduleId && setInstanceModule(app.doc, lead.substitution, moduleId)}
      />
      <InstanceCard
        nested
        kind="siteHeterogeneity"
        instanceId={lead.siteHeterogeneity}
        qualifier={selected.id}
        optional
        onmodule={(moduleId) => setRowSiteHeterogeneity(app.doc, selected.id, moduleId)}
      />
      <div class="nested">
        <div class="field">
          <label for="codon-scheme">Partition into codon positions</label>
          <Info about="partitioning into codon positions">
            For protein-coding sequences that start at the first codon position. Each group of codon positions has
            a relative rate of its own. What else it has of its own is chosen below: the rates of the substitution
            model, the model of rate heterogeneity among sites, and the base frequencies.
          </Info>
          <div class="control">
            <select
              id="codon-scheme"
              value={selected.scheme}
              disabled={!canSplitByCodon(selected) || sharing(selected).length > 0}
              onchange={(e) => setRowCodonScheme(app.doc, selected.id, e.currentTarget.value as CodonScheme)}
            >
              {#each SCHEMES as scheme (scheme.value)}<option value={scheme.value}>{scheme.label}</option>{/each}
            </select>
          </div>
          {#if !canSplitByCodon(selected)}
            <p class="help">These sites are not a run of consecutive sites, so they cannot be split by codon position.</p>
          {:else if sharing(selected).length > 0}
            <p class="help">Give this partition a separate copy of its substitution model to split it by codon position.</p>
          {/if}
        </div>
        <fieldset class="checks" disabled={selected.scheme === 'none'}>
          {#each UNLINKS as unlink (unlink.key)}
            <label class="check">
              <input
                type="checkbox"
                checked={selected.scheme !== 'none' && !selected.links[unlink.key]}
                onchange={(e) => setCodonLinks(app.doc, selected.id, { [unlink.key]: !e.currentTarget.checked })}
              />
              {unlink.label}
            </label>
          {/each}
        </fieldset>
      </div>
    </section>
  {/if}
{/if}
