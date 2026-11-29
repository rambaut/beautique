<script lang="ts">
  import { SLOT_LABELS } from '@beautique/core';
  import { builtinTemplates, type BuiltinTemplate } from '@beautique/modules';
  import { app } from '../lib/state.svelte';
  import ErrorMessage from '../lib/ErrorMessage.svelte';
  import Info from '../lib/Info.svelte';

  const templates = builtinTemplates.map((t) => ({ ...t, description: t.make().template?.description ?? '' }));

  function choose(template: BuiltinTemplate): void {
    app.useTemplate(template.make(), template.title);
  }

  function openFile(event: Event): void {
    const input = event.currentTarget as HTMLInputElement;
    if (input.files?.length) void app.importFiles(input.files);
    input.value = '';
  }

  function loadModules(event: Event): void {
    const input = event.currentTarget as HTMLInputElement;
    if (input.files?.length) void app.loadModules(input.files);
    input.value = '';
  }
</script>

<section class="card">
  <Info corner about="templates">
    A template is a ready-made design for an analysis. It asks for a few settings and takes care of the rest; you
    can still see and change everything by showing all the steps. Any analysis can be saved as a template of your
    own, in the Save as template step when all steps are shown.
  </Info>
  <p>
    Choose a design for the analysis.
    {#if app.alignments.length > 0}The data you have loaded are kept.{/if}
  </p>
  <ul class="templates">
    {#each templates as template (template.id)}
      <li>
        <button aria-pressed={app.guided && app.templateTitle === template.title} onclick={() => choose(template)}>
          <strong>{template.title}</strong>
          <span>{template.description}</span>
        </button>
      </li>
    {/each}
  </ul>
  <ErrorMessage message={app.importError} ondismiss={() => (app.importError = null)} />
  <div class="control">
    <label class="button">
      Open a template file
      <input type="file" accept=".json,application/json" onchange={openFile} />
    </label>
    <button onclick={() => app.useTemplate(templates[0].make(), null, false)}>Design the analysis step by step</button>
  </div>
</section>

<section class="card">
  <h2>
    Extra modules
    <Info about="extra modules">
      A module adds a model to BEAUtique: a substitution model, a clock, a tree prior or a trait model. Modules that
      are not built in come as JavaScript files. Loaded modules last until the page is reloaded; load them again
      before opening a project that uses them.
    </Info>
  </h2>
  <div class="control">
    <label class="button">
      Load module files
      <input type="file" accept=".js,.mjs,text/javascript" multiple onchange={loadModules} />
    </label>
  </div>
  <p class="help">A module is a program that runs in this page. Load only files from people you trust.</p>
  <ErrorMessage message={app.moduleError} ondismiss={() => (app.moduleError = null)} />
  {#if app.moduleFiles.length > 0}
    <table>
      <thead><tr><th>Module</th><th>Kind</th><th>File</th></tr></thead>
      <tbody>
        {#each app.moduleFiles as loaded (loaded.file)}
          {#each loaded.modules as module (module.id)}
            <tr><td>{module.label} <span class="help mono">{module.id}</span></td><td>{SLOT_LABELS[module.slot]}</td><td>{loaded.file}</td></tr>
          {/each}
        {/each}
      </tbody>
    </table>
  {/if}
</section>
