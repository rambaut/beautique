<script lang="ts">
  interface Props {
    /** The message; nothing is shown when there is none. */
    message: string | null;
    /** Called to clear the message. */
    ondismiss: () => void;
  }
  let { message, ondismiss }: Props = $props();
</script>

{#if message}
  <p class="message dismissable" role="alert">
    <span>{message}</span>
    <button type="button" class="dismiss" aria-label="Dismiss this message" title="Dismiss" onclick={ondismiss}>×</button>
  </p>
{/if}
