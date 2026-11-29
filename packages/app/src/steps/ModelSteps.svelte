<script lang="ts">
  import { setInstanceModule, type Slot } from '@beautique/core';
  import InstanceCard from '../lib/InstanceCard.svelte';
  import { app } from '../lib/state.svelte';

  let { step }: { step: 'clock' | 'tree' } = $props();

  /** The distinct models of a partition-level slot, in partition order. */
  function distinct(slot: 'clock'): string[] {
    return [...new Set(app.doc.partitions.map((p) => p[slot]))];
  }

  function qualifier(slot: Slot, id: string, count: number): string {
    return count > 1 ? (app.doc.components.find((c) => c.id === id)?.name ?? '') : '';
  }

  const setModule = (id: string) => (moduleId: string | null) => {
    if (moduleId) setInstanceModule(app.doc, id, moduleId);
  };
</script>

{#if step === 'clock'}
  {@const ids = distinct('clock')}
  {#each ids as id (id)}
    <InstanceCard kind="clock" instanceId={id} titled={ids.length > 1} qualifier={qualifier('clock', id, ids.length)} onmodule={setModule(id)} />
  {/each}
{:else}
  <InstanceCard kind="treePrior" instanceId={app.doc.tree.treePrior} onmodule={setModule(app.doc.tree.treePrior)} />
  <InstanceCard kind="startingTree" instanceId={app.doc.tree.startingTree} onmodule={setModule(app.doc.tree.startingTree)} />
{/if}
