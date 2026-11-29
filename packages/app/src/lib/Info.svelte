<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    /**
     * What the explanation is about, for the button's tooltip and accessible description. (Not in its name, so
     * that the name of the field it explains still identifies the field alone.)
     */
    about?: string;
    /** Placed at the top right of its card, for an explanation of the whole card. */
    corner?: boolean;
    children: Snippet;
  }
  let { about = '', corner = false, children }: Props = $props();

  const WIDTH = 352;
  let open = $state(false);
  let style = $state('');
  let root: HTMLElement;
  let button: HTMLButtonElement;

  /** Show the explanation beside the button: below it, or above when it is low on the page. */
  function toggle(): void {
    if (open) {
      open = false;
      return;
    }
    const at = button.getBoundingClientRect();
    const width = Math.min(WIDTH, window.innerWidth - 16);
    const left = Math.max(8, Math.min(at.left, window.innerWidth - width - 8));
    const vertical =
      at.bottom > window.innerHeight * 0.65 ? `bottom: ${window.innerHeight - at.top + 4}px` : `top: ${at.bottom + 4}px`;
    style = `left: ${left}px; width: ${width}px; ${vertical}`;
    open = true;
  }

  const close = (): void => {
    open = false;
  };
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && close()} onresize={close} onscrollcapture={close} />
<svelte:document onpointerdown={(e) => open && !root.contains(e.target as Node) && close()} />

<span class="info" class:corner bind:this={root}>
  <button
    type="button"
    class="info-button"
    aria-label="More information"
    title={about ? `About ${about}` : undefined}
    aria-expanded={open}
    onclick={toggle}
    bind:this={button}>i</button
  >
  {#if open}<span class="info-text" role="note" {style}>{@render children()}</span>{/if}
</span>
