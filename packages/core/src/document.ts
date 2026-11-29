/**
 * The analysis document: one versioned JSON format for projects and templates.
 * A template is a document without data, plus a list of the settings that
 * should be asked for when it is applied.
 */

import { detectDateSpec, type AlignmentData, type DataSection, type SiteRange } from './data';
import { attachAlignment } from './partitions';
import type { PriorSpec, Slot } from './module-api';
import type { OptionsSchema, OptionValues, SchemaRefs } from './schema';
import type { TaxonSet } from './taxonsets';
import { DEFAULT_TIME_SCALE, type Timeline, type TimeScale } from './timeline';
import type { Trait } from './traits';

export const DOCUMENT_FORMAT = 'beautique';
export const DOCUMENT_FORMAT_VERSION = 1;

/** A configured use of a module. Partitions and the tree refer to instances by id. */
export interface ModelInstance {
  id: string;
  slot: Slot;
  /** Module id. */
  module: string;
  /** Display name; also the XML id prefix when several instances share a slot. */
  name: string;
  /** Explicitly set options. Options not present take the module's default. */
  options: OptionValues;
}

/**
 * What the codon-position classes of a partition share. BEAUti puts these the other way round, as
 * things to unlink; each is false (not shared: every class has its own) unless set.
 */
export interface CodonLinks {
  /** The parameters of the substitution model, other than the base frequencies. */
  substitution?: boolean;
  /** The base frequencies. */
  frequencies?: boolean;
  /** The parameters of the model of rate heterogeneity among sites. */
  heterogeneity?: boolean;
}

/** Carried by each of the partitions that a partition was split into by codon position. */
export interface CodonSplit {
  /** The id the partition had before it was split, and has again if the split is undone. The same for every class. */
  group: string;
  /** The name of the partition that was split. */
  name: string;
  /** The sites of the partition that was split; all the sites of the alignment when absent. */
  sites?: SiteRange[];
  link?: CodonLinks;
}

export interface Partition {
  id: string;
  /** Display name; empty in a template means "take the alignment's name". */
  name: string;
  /** Id of the alignment, or null in a template that is not yet bound to data. */
  alignment: string | null;
  /** The alignment columns in this partition; all of them when absent. */
  sites?: SiteRange[];
  /**
   * Set when this is one class of codon positions of a partition that was split by codon position.
   * The classes always have the same models as the first of them (its module and options are used
   * for all), each with a relative rate of its own, and share the parameters that `link` says.
   */
  codon?: CodonSplit;
  substitution: string;
  /** Optional: null means no among-site rate heterogeneity. */
  siteHeterogeneity: string | null;
  clock: string;
}

export interface TreeSpec {
  tree: string;
  startingTree: string;
  treePrior: string;
}

export interface ParameterOverride {
  value?: number | number[];
  prior?: PriorSpec;
}

export interface OperatorOverride {
  weight?: number;
  tuning?: number;
  disabled?: boolean;
}

export interface McmcSettings {
  chainLength: number;
  logEvery: number;
  screenLogEvery: number;
  operatorStrategy: 'standard' | 'hmc';
}

export interface TemplateInfo {
  description?: string;
  /**
   * Paths of the settings to ask for when the template is applied. Settings
   * with a value in the document and not listed here are fixed; settings with
   * no value take the module default.
   */
  ask: string[];
}

export interface AnalysisDocument {
  format: typeof DOCUMENT_FORMAT;
  formatVersion: number;
  kind: 'project' | 'template';
  /** Analysis name; used as the stem of output file names. */
  name: string;
  data: DataSection;
  /** Named subsets of the taxa that models and statistics refer to. */
  taxonSets?: TaxonSet[];
  /**
   * How times are given in the timelines and in the dates of the taxa in the
   * BEAST file; calendar dates when absent.
   */
  timeScale?: TimeScale;
  /**
   * A date, as yyyy-MM-dd or a decimal year, that stands as the present in place of the date of the
   * most recent sample: ages and the epochs of timelines are counted back from it.
   */
  timeOrigin?: string;
  /** Named divisions of time into epochs that models refer to. */
  timelines?: Timeline[];
  /** Per-taxon values analysed with a trait model. */
  traits?: Trait[];
  partitions: Partition[];
  tree: TreeSpec;
  components: ModelInstance[];
  /** Overrides keyed by `<instance id>/<parameter name>` (see `ResolvedParameter.key`). */
  parameters: Record<string, ParameterOverride>;
  /** Overrides keyed by `<instance id>/<operator key>` (see `ResolvedOperator.key`). */
  operators: Record<string, OperatorOverride>;
  mcmc: Partial<McmcSettings>;
  template?: TemplateInfo;
}

export const mcmcSchema: OptionsSchema = {
  chainLength: {
    type: 'integer',
    label: 'Chain length',
    help: 'Number of MCMC states to run.',
    default: 10_000_000,
    min: 1,
    units: 'states',
  },
  logEvery: {
    type: 'integer',
    label: 'Log parameters and trees every',
    default: 1000,
    min: 1,
    units: 'states',
  },
  screenLogEvery: {
    type: 'integer',
    label: 'Echo to screen every',
    default: 1000,
    min: 1,
    units: 'states',
  },
  operatorStrategy: {
    type: 'choice',
    label: 'Operators',
    help: 'Gradient-based (HMC) operators are used only by models that provide them.',
    default: 'standard',
    choices: [
      { value: 'standard', label: 'Standard' },
      { value: 'hmc', label: 'HMC where available' },
    ],
  },
};

export function findInstance(doc: AnalysisDocument, id: string | null): ModelInstance | undefined {
  return id === null ? undefined : doc.components.find((c) => c.id === id);
}

export function timeScaleOf(doc: AnalysisDocument): TimeScale {
  return doc.timeScale ?? DEFAULT_TIME_SCALE;
}

/** The shared objects of a document that reference fields may point to. */
export function schemaRefs(doc: AnalysisDocument): SchemaRefs {
  return {
    taxonSets: (doc.taxonSets ?? []).map(({ id, name }) => ({ id, name })),
    timelines: (doc.timelines ?? []).map(({ id, name }) => ({ id, name })),
  };
}

/** Check that a parsed JSON value looks like a document this version can read. */
export function assertDocument(value: unknown): asserts value is AnalysisDocument {
  const doc = value as Partial<AnalysisDocument> | null;
  if (!doc || typeof doc !== 'object' || doc.format !== DOCUMENT_FORMAT) {
    throw new Error('Not a BEAUtique document');
  }
  if (typeof doc.formatVersion !== 'number' || doc.formatVersion > DOCUMENT_FORMAT_VERSION) {
    throw new Error(
      `Document format version ${doc.formatVersion} is newer than this version of BEAUtique supports (${DOCUMENT_FORMAT_VERSION})`,
    );
  }
  if (!Array.isArray(doc.partitions) || !Array.isArray(doc.components) || !doc.tree || !doc.data) {
    throw new Error('BEAUtique document is missing required sections');
  }
}

/**
 * Attach alignments to a document (see `attachAlignment` for how partitions
 * are made). Dates set to `auto` are detected from the taxon labels. Returns
 * a new document.
 */
export function bindData(doc: AnalysisDocument, alignments: AlignmentData[]): AnalysisDocument {
  const bound: AnalysisDocument = structuredClone({ ...doc, data: { ...doc.data, alignments: [] } });
  bound.kind = 'project';
  for (const alignment of alignments) attachAlignment(bound, alignment);
  bound.data.alignments = alignments;
  if (bound.data.dates.mode === 'auto') {
    bound.data.dates = detectDateSpec(alignments.flatMap((a) => a.sequences.map((s) => s.label)));
  }
  return bound;
}
