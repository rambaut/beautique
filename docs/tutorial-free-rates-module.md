# Tutorial: adding a model to BEAUtique (free rates among sites)

You have a model in BEAST and know the XML it needs. This tutorial shows how to make BEAUtique offer the model and write that XML, using the free rates model of rate heterogeneity among sites as the example. [writing-modules.md](writing-modules.md) is the reference for the module API.

The finished module is [`packages/modules/src/siteHeterogeneity/freerates.module.ts`](../packages/modules/src/siteHeterogeneity/freerates.module.ts), listed in full at the end.

## The XML to be generated

For one partition with HKY and four rate categories, the model needs this in the BEAST file:

```xml
<!-- the site model: an element of its own, in place of <siteModel> -->
<freeRateSiteRateModel id="siteModel" categories="4">
  <substitutionModel>
    <HKYModel idref="hky"/>
  </substitutionModel>
  <rates>
    <parameter id="freeRates.rates" value="0.25 0.75 1.25 1.75" lower="0"/>
  </rates>
  <weights>
    <parameter id="freeRates.weights" value="0.25 0.25 0.25 0.25" lower="0" upper="1"/>
  </weights>
</freeRateSiteRateModel>

<!-- in the tree likelihood -->
<partition>
  <patterns idref="patterns"/>
  <freeRateSiteRateModel idref="siteModel"/>
</partition>

<!-- in <operators>: the moves that keep the weights summing to 1 and the mean rate at 1 -->
<freeRateDeltaExchange delta="0.5" weight="2">
  <weights><parameter idref="freeRates.weights"/></weights>
  <rates><parameter idref="freeRates.rates"/></rates>
</freeRateDeltaExchange>
<freeRateUpDownOperator scaleFactor="0.75" weight="2">
  <weights><parameter idref="freeRates.weights"/></weights>
  <rates><parameter idref="freeRates.rates"/></rates>
</freeRateUpDownOperator>

<!-- in <prior> -->
<exponentialPrior mean="1" offset="0">
  <parameter idref="freeRates.rates"/>
</exponentialPrior>
<dirichletPrior alpha="1" sumsTo="1">
  <parameter idref="freeRates.weights"/>
</dirichletPrior>

<!-- in the file log -->
<parameter idref="freeRates.rates"/>
<parameter idref="freeRates.weights"/>
```

What varies with the settings in BEAUtique:

| Setting | Effect on the XML |
|---|---|
| Number of rate categories | The `categories` attribute, and the number of values in `rates` and `weights` |
| Several partitions, or a partition split by codon position | One site model for each, with a `<relativeRate>` inside it, and ids with a prefix (`CP3.freeRates.rates`) |
| Rate heterogeneity linked across codon positions | The later codon positions refer to the first one's `rates` and `weights`, and have no operators or priors of their own |
| Priors, starting values, operator weights and tuning | Whatever the user sets in the Priors and Operators steps |

## How a module produces it

A module is one file that describes one model. It does not write the file. It declares four things, and BEAUtique assembles the XML from them:

| The module declares | BEAUtique writes |
|---|---|
| `options`: the settings | The form in the app, the `--set` paths on the command line, and their validation |
| `parameters`: names, starting values, bounds, default priors | The `<prior>` block, the log columns, the rows of the Priors step |
| `operators`: the moves | The `<operators>` block, the rows of the Operators step |
| `generate`: the model's own elements, by section | Each section in its place in the file, with ids prefixed where there are several partitions |

So of the XML above, the module itself builds only the `<rates>` and `<weights>` children. Everything else follows from declarations.

## Step 1: create the file

Built-in modules are in `packages/modules/src/<slot>/` and are named `<name>.module.ts`. A model of rate heterogeneity fills the `siteHeterogeneity` slot:

```
packages/modules/src/siteHeterogeneity/freerates.module.ts
```

The file name is the registration: every `*.module.ts` file is found when BEAUtique is built. Nothing is added anywhere else. (The default template in `packages/modules/src/index.ts` lists the models a new analysis starts with, not the models that exist.)

`gamma.module.ts`, next to it, is the nearest thing to copy from.

## Step 2: the module and its setting

```ts
import { defineModule, type ModuleContext } from '@beautique/core';

const categories = (ctx: ModuleContext): number => ctx.options.categories as number;

export default defineModule({
  apiVersion: 1,
  id: 'siteHeterogeneity.freerates',
  slot: 'siteHeterogeneity',
  label: 'Free rates',
  description:
    'Rates vary among sites in a number of categories, each with a rate and a proportion of the sites that are estimated, with no distribution assumed for them. The rates average to 1 over the sites.',
  citation: 'Yang (1995) Genetics 139:993-1005; Soubrier et al. (2012) Mol Biol Evol 29:3345-3358',
  minBeast: '10.7.0',
  options: {
    categories: {
      type: 'integer',
      label: 'Number of rate categories',
      default: 4,
      min: 2,
      max: 32,
    },
  },
  // parameters, operators and XML follow
});
```

- `id` is `<slot>.<name>`. It is what a saved analysis and `--set` refer to.
- `label` is the entry in the "Among-site rate heterogeneity model" menu of the Partitions panel. `description` and `citation` are behind the (i) button beside it.
- `options` is the one setting. The app shows it as a number field under the menu, and it is `models.siteHeterogeneity.categories` on the command line. In the module its value is `ctx.options.categories`; every function of the module is given `ctx`.
- `minBeast` records the first BEAST version that can run the XML.

## Step 3: the parameters

Each parameter is declared once: its name, starting value, bounds and default prior. From this BEAUtique writes the `<parameter>` element where the module asks for it, the prior, and the log column.

```ts
parameters: (ctx) => {
  const k = categories(ctx);
  return [
    {
      name: 'freeRates.rates',
      description: `Relative rate of each of the ${k} rate categories (their average over the sites is 1)`,
      // evenly spread about 1, so that with equal weights their mean is 1: 0.25, 0.75, 1.25, 1.75 for four
      value: Array.from({ length: k }, (_, i) => Number(((2 * i + 1) / k).toPrecision(10))),
      lower: 0,
      prior: { type: 'exponential', mean: 1 },
    },
    {
      name: 'freeRates.weights',
      description: `Proportion of sites in each of the ${k} rate categories`,
      value: Array.from({ length: k }, () => 1 / k),
      lower: 0,
      upper: 1,
      prior: { type: 'dirichlet', alpha: 1, sumsTo: 1 },
    },
  ];
},
```

- `parameters` is a function of `ctx`, so the number of values follows the setting.
- An array for `value` makes a parameter of that many dimensions, written as `value="0.25 0.75 1.25 1.75"`.
- `name` is local to the module. BEAUtique puts the partition's prefix in front when there is more than one site model.
- The starting values must satisfy the model's constraints for any number of categories: equal weights, and rates of `(2i + 1) / k`, give weights that sum to 1 and a weighted mean rate of exactly 1.
- `prior` is the default; the user can change it in the Priors step. `description` is what that step shows beside the parameter.

## Step 4: the operators

The rates and weights are tied, so they are moved only by the two operators made for the model. Each takes both parameters as children.

```ts
operators: (ctx) => {
  const { el } = ctx.xml;
  const both = () => [
    el('weights', {}, [ctx.paramRef('freeRates.weights')]),
    el('rates', {}, [ctx.paramRef('freeRates.rates')]),
  ];
  return [
    {
      key: 'freeRates.weights.deltaExchange',
      label: `freeRateDeltaExchange(${ctx.id('freeRates.weights')})`,
      element: 'freeRateDeltaExchange',
      tuning: { name: 'delta', value: 0.5 },
      weight: 2,
      children: both(),
    },
    {
      key: 'freeRates.rates.upDown',
      label: `freeRateUpDown(${ctx.id('freeRates.rates')})`,
      element: 'freeRateUpDownOperator',
      tuning: { name: 'scaleFactor', value: 0.75 },
      weight: 2,
      children: both(),
    },
  ];
},
```

- `element` is the operator's element; `tuning` becomes its attribute (`delta="0.5"`); `weight` is its `weight`. The user can change the weight and the tuning in the Operators step.
- `children` is what goes inside. `ctx.xml.el(name, attributes, children)` makes an element, and `ctx.paramRef(name)` makes `<parameter idref="..."/>` with the parameter's full id.
- `key` identifies the operator, so that a user's changes to it are kept. `label` is its name in the Operators step; `ctx.id(local)` gives a local name its prefix.
- `both` is a function so that each operator has its own copy of the elements.

## Step 5: the model's own XML

`generate` returns elements by section. A model of rate heterogeneity contributes to the `siteModel` section: the children of the site model that belong to it.

```ts
generate: (ctx) => {
  const { el } = ctx.xml;
  return {
    siteModel: [
      el('rates', {}, [ctx.param('freeRates.rates')]),
      el('weights', {}, [ctx.param('freeRates.weights')]),
    ],
  };
},
```

`ctx.param(name)` gives the defining element, `<parameter id="..." value="..." lower="..."/>`, with the value and bounds as the user has set them. Use it once, where the parameter is defined, and `ctx.paramRef(name)` elsewhere.

By default those children go inside `<siteModel>`, which is right for a model like gamma. Free rates is a site model element of its own, so the module also says which element, and its attributes:

```ts
siteModel: (ctx) => ({ element: 'freeRateSiteRateModel', attrs: { categories: categories(ctx) } }),
```

BEAUtique then writes `<freeRateSiteRateModel>` in place of `<siteModel>`: it gives it the site model's id and the `categories` attribute, puts in the `<substitutionModel>` and, where there are several partitions, the `<relativeRate>`, adds the module's children, and uses the same element name in the tree likelihood and wherever else the site model is referred to.

That is the whole module.

## What the settings in BEAUtique do

**Choosing the model.** In the Partitions panel, select a partition and choose "Free rates" as its among-site rate heterogeneity model. On the command line:

```
node packages/cli/dist/beautique.js generate --data examples/data/YFV.fasta \
    --set models.siteHeterogeneity.module=siteHeterogeneity.freerates
```

**Number of rate categories.** The field under the menu, or `--set models.siteHeterogeneity.categories=6`. It changes the attribute and the length of both parameters:

```xml
<freeRateSiteRateModel id="siteModel" categories="6">
  ...
  <parameter id="freeRates.rates" value="0.1666666667 0.5 0.8333333333 1.166666667 1.5 1.833333333" lower="0"/>
```

**Partitioning into codon positions.** Each codon position gets a site model of its own, with a relative rate, and its ids are prefixed. Nothing in the module handles this:

```xml
<freeRateSiteRateModel id="CP3.siteModel" categories="4">
  <substitutionModel>
    <HKYModel idref="CP3.hky"/>
  </substitutionModel>
  <relativeRate weight="3">
    <parameter id="CP3.nu" value="0.5" lower="0" upper="1"/>
  </relativeRate>
  <rates>
    <parameter id="CP3.freeRates.rates" value="0.25 0.75 1.25 1.75" lower="0"/>
  </rates>
  ...
```

**Linking rate heterogeneity across codon positions** (unticking "Unlink rate heterogeneity model across codon positions"). The later positions refer to the first position's parameters. `ctx.param` returns a reference in place of a definition, and the operators and priors of the later positions are left out, since they would be second copies:

```xml
<freeRateSiteRateModel id="CP3.siteModel" categories="4">
  ...
  <rates>
    <parameter idref="CP1+2.freeRates.rates"/>
  </rates>
```

**Priors and operators.** The Priors step lists `freeRates.rates` and `freeRates.weights` with their priors and starting values, and the Operators step lists the two operators with their weights and tuning. Changes there are what `ctx.param` and the `<prior>` and `<operators>` blocks then write.

## Testing

**Unit tests** check the XML text, in `packages/modules/test/generate.test.ts`.

- Add the module's id to the list in the test `are discovered from the module files`. The list is alphabetical, and the test fails until the id is there.
- Add a `describe` block for the model. The free rates tests check the site model element and its children, the two operators (and that no other operator moves the parameters), the priors, the codon-position cases above, and that the starting values meet the constraints for several numbers of categories. Call `checkReferences(xml)` in each: it fails if an `idref` points at nothing or an id is used twice.

```
npm test
npm run typecheck
```

**A run in BEAST.** Generate a file and run it briefly:

```
npm run build:cli
node packages/cli/dist/beautique.js generate --data examples/data/YFV.fasta \
    --set models.siteHeterogeneity.module=siteHeterogeneity.freerates \
    --set mcmc.chainLength=2000 -o out/free-rates.xml
npm run beast -- out/free-rates.xml
```

`npm run beast` uses the BEAST build in `../BEAST` (or `$BEAST_HOME`), and BEAGLE from `/usr/local/lib`, `/opt/homebrew/lib` or `$BEAGLE_LIB`.

Then add the model to `scripts/check-beast.mjs`, which generates each listed analysis and runs it for 2000 states. List the model alone and in the combinations that change its XML:

```js
'free-rates': [...M('siteHeterogeneity', 'siteHeterogeneity.freerates')],
'free-rates-codon': [...M('siteHeterogeneity', 'siteHeterogeneity.freerates'), '--codon', '1+2+3'],
'free-rates-codon-linked': [...M('siteHeterogeneity', 'siteHeterogeneity.freerates'), '--codon', '12+3', '--codon-link', 'heterogeneity,frequencies'],
```

```
npm run check:beast
```

**A browser test**, in `e2e/app.spec.ts`: choose the model in the Partitions panel and look for `<freeRateSiteRateModel` in the XML preview.

```
npm run e2e
```

## Checklist

- [ ] The file is `packages/modules/src/<slot>/<name>.module.ts`; nothing is registered anywhere else.
- [ ] `id` is `<slot>.<name>`; label, description and citation are filled in.
- [ ] Each setting that changes the XML is an option.
- [ ] Each parameter has the right number of values, its bounds, and a default prior.
- [ ] Starting values satisfy the model's constraints for every value of the options.
- [ ] The operators are the ones the model needs, and no others move its parameters.
- [ ] `ctx.param` where a parameter is defined; `ctx.paramRef` where it is referred to.
- [ ] The module id is in the discovery test; the XML is tested; `checkReferences` is called.
- [ ] The model is in `scripts/check-beast.mjs`, alone and with codon positions, and `npm run check:beast` passes.

## The finished module

```ts
import { defineModule, type ModuleContext } from '@beautique/core';

const categories = (ctx: ModuleContext): number => ctx.options.categories as number;

export default defineModule({
  apiVersion: 1,
  id: 'siteHeterogeneity.freerates',
  slot: 'siteHeterogeneity',
  label: 'Free rates',
  description:
    'Rates vary among sites in a number of categories, each with a rate and a proportion of the sites that are estimated, with no distribution assumed for them. The rates average to 1 over the sites.',
  citation: 'Yang (1995) Genetics 139:993-1005; Soubrier et al. (2012) Mol Biol Evol 29:3345-3358',
  minBeast: '10.7.0',
  options: {
    categories: {
      type: 'integer',
      label: 'Number of rate categories',
      default: 4,
      min: 2,
      max: 32,
    },
  },
  parameters: (ctx) => {
    const k = categories(ctx);
    return [
      {
        name: 'freeRates.rates',
        description: `Relative rate of each of the ${k} rate categories (their average over the sites is 1)`,
        // evenly spread about 1, so that with equal weights their mean is 1: 0.25, 0.75, 1.25, 1.75 for four
        value: Array.from({ length: k }, (_, i) => Number(((2 * i + 1) / k).toPrecision(10))),
        lower: 0,
        prior: { type: 'exponential', mean: 1 },
      },
      {
        name: 'freeRates.weights',
        description: `Proportion of sites in each of the ${k} rate categories`,
        value: Array.from({ length: k }, () => 1 / k),
        lower: 0,
        upper: 1,
        prior: { type: 'dirichlet', alpha: 1, sumsTo: 1 },
      },
    ];
  },
  // The rates and the weights are tied: the weights sum to 1 and the weighted mean of the rates is 1.
  // These two operators move them in ways that keep both true, which the general operators do not.
  operators: (ctx) => {
    const { el } = ctx.xml;
    const both = () => [el('weights', {}, [ctx.paramRef('freeRates.weights')]), el('rates', {}, [ctx.paramRef('freeRates.rates')])];
    return [
      {
        key: 'freeRates.weights.deltaExchange',
        label: `freeRateDeltaExchange(${ctx.id('freeRates.weights')})`,
        element: 'freeRateDeltaExchange',
        tuning: { name: 'delta', value: 0.5 },
        weight: 2,
        children: both(),
      },
      {
        key: 'freeRates.rates.upDown',
        label: `freeRateUpDown(${ctx.id('freeRates.rates')})`,
        element: 'freeRateUpDownOperator',
        tuning: { name: 'scaleFactor', value: 0.75 },
        weight: 2,
        children: both(),
      },
    ];
  },
  // not a child of <siteModel>: a site model element of its own
  siteModel: (ctx) => ({ element: 'freeRateSiteRateModel', attrs: { categories: categories(ctx) } }),
  generate: (ctx) => {
    const { el } = ctx.xml;
    return {
      siteModel: [
        el('rates', {}, [ctx.param('freeRates.rates')]),
        el('weights', {}, [ctx.param('freeRates.weights')]),
      ],
    };
  },
});
```
