/**
 * Editing the partition structure of a document: attaching alignments,
 * splitting by codon position, and linking or unlinking models between
 * partitions. All functions change the document in place.
 */

import type { CharSet, SiteRange } from './data';
import type { AnalysisDocument, CodonLinks, ModelInstance, Partition } from './document';
import type { Slot } from './module-api';

export type CodonScheme = 'none' | '12+3' | '1+2+3';

/** What these functions need to know about an alignment (not its sequences). */
export interface AlignmentInfo {
  id: string;
  name: string;
  charsets?: CharSet[];
}

const CODON_CLASSES: Record<Exclude<CodonScheme, 'none'>, { label: string; ranges: SiteRange[] }[]> = {
  '12+3': [
    { label: 'CP1+2', ranges: [{ from: 1, every: 3 }, { from: 2, every: 3 }] },
    { label: 'CP3', ranges: [{ from: 3, every: 3 }] },
  ],
  '1+2+3': [
    { label: 'CP1', ranges: [{ from: 1, every: 3 }] },
    { label: 'CP2', ranges: [{ from: 2, every: 3 }] },
    { label: 'CP3', ranges: [{ from: 3, every: 3 }] },
  ],
};

export function usedInstanceIds(doc: AnalysisDocument): Set<string> {
  const ids = new Set<string>([doc.tree.tree, doc.tree.startingTree, doc.tree.treePrior]);
  for (const p of doc.partitions) {
    ids.add(p.substitution);
    ids.add(p.clock);
    if (p.siteHeterogeneity !== null) ids.add(p.siteHeterogeneity);
  }
  for (const trait of doc.traits ?? []) if (trait.model !== null) ids.add(trait.model);
  return ids;
}

function pruneUnused(doc: AnalysisDocument): void {
  const used = usedInstanceIds(doc);
  for (let i = doc.components.length - 1; i >= 0; i--) {
    if (!used.has(doc.components[i].id)) doc.components.splice(i, 1);
  }
}

function newInstanceId(doc: AnalysisDocument, slot: Slot): string {
  for (let n = 2; ; n++) {
    const id = `${slot}-${n}`;
    if (!doc.components.some((c) => c.id === id)) return id;
  }
}

function cloneInstance(doc: AnalysisDocument, id: string): string {
  const source = doc.components.find((c) => c.id === id);
  if (!source) throw new Error(`Model "${id}" is not defined`);
  const copy: ModelInstance = { ...source, id: newInstanceId(doc, source.slot), options: { ...source.options } };
  doc.components.push(copy);
  return copy.id;
}

function uniquePartitionId(doc: AnalysisDocument, wanted: string): string {
  let id = wanted;
  for (let n = 2; doc.partitions.some((p) => p.id === id); n++) id = `${wanted}-${n}`;
  return id;
}

/**
 * Name each partition-level model after the partitions that use it. The name
 * becomes the XML id prefix when there is more than one model of a kind.
 */
function syncInstanceNames(doc: AnalysisDocument): void {
  for (const slot of ['substitution', 'siteHeterogeneity', 'clock'] as const) {
    for (const instance of doc.components.filter((c) => c.slot === slot)) {
      const names = doc.partitions.filter((p) => p[slot] === instance.id).map((p) => p.name);
      if (names.length === 0 || names.some((n) => n === '')) continue;
      instance.name = names.length <= 2 ? names.join('+') : `${names[0]}+${names.length - 1}`;
    }
  }
}

function finish(doc: AnalysisDocument): void {
  pruneUnused(doc);
  syncInstanceNames(doc);
}

/**
 * Add partitions for an alignment. Unbound partitions (from a template) are
 * used if there are any: all of them take the alignment, keeping their site
 * ranges, so a template can hold a codon-position split. Otherwise the new
 * partitions share the models of the first partition. An alignment with
 * charsets gets one partition per charset.
 */
export function attachAlignment(doc: AnalysisDocument, alignment: AlignmentInfo): void {
  const unbound = doc.partitions.filter((p) => p.alignment === null);
  const model = unbound[0] ?? doc.partitions[0];
  if (!model) throw new Error('The document has no partition to take models from');
  const index = unbound.length > 0 ? doc.partitions.indexOf(unbound[0]) : doc.partitions.length;
  doc.partitions = doc.partitions.filter((p) => p.alignment !== null);

  const links = { substitution: model.substitution, siteHeterogeneity: model.siteHeterogeneity, clock: model.clock };
  const added: Partition[] = [];
  if (alignment.charsets && alignment.charsets.length > 0) {
    for (const charset of alignment.charsets) {
      added.push({
        id: uniquePartitionId(doc, `${alignment.id}:${charset.name}`),
        name: charset.name,
        alignment: alignment.id,
        sites: charset.ranges.map((r) => ({ ...r })),
        ...links,
      });
    }
  } else if (unbound.length > 1) {
    for (const partition of unbound) {
      added.push({ ...partition, id: uniquePartitionId(doc, `${alignment.id}:${partition.name || added.length + 1}`), alignment: alignment.id });
      doc.partitions.splice(index + added.length - 1, 0, added[added.length - 1]);
    }
    finish(doc);
    return;
  } else {
    added.push({
      id: uniquePartitionId(doc, alignment.id),
      name: unbound[0] && unbound[0].name !== '' ? unbound[0].name : alignment.name,
      alignment: alignment.id,
      ...(unbound[0]?.sites ? { sites: unbound[0].sites } : {}),
      ...links,
    });
  }
  doc.partitions.splice(index, 0, ...added);
  finish(doc);
}

/** Remove an alignment's partitions. The last partition is kept, unbound, to hold the models. */
export function detachAlignment(doc: AnalysisDocument, alignmentId: string): void {
  const removed = doc.partitions.filter((p) => p.alignment === alignmentId);
  if (removed.length === 0) return;
  doc.partitions = doc.partitions.filter((p) => p.alignment !== alignmentId);
  if (doc.partitions.length === 0) {
    const { substitution, siteHeterogeneity, clock } = removed[0];
    doc.partitions.push({ id: 'partition', name: '', alignment: null, substitution, siteHeterogeneity, clock });
  }
  finish(doc);
}

function sameRanges(a: SiteRange[] | undefined, b: SiteRange[]): boolean {
  return JSON.stringify(a ?? []) === JSON.stringify(b);
}

/**
 * A partition as it is shown and edited: one for each input file (or each character set of a NEXUS
 * file), whether or not it is split by codon position. A split one is several partitions of the
 * document, one for each class of codon positions.
 */
export interface PartitionRow {
  /** The id of the partition: that of the document's partition, or of the group of its codon classes. */
  id: string;
  name: string;
  alignment: string | null;
  /** The sites of the whole partition; all the sites of the alignment when absent. */
  sites?: SiteRange[];
  scheme: CodonScheme;
  /** The document's partitions: one, or one for each class of codon positions, the first of which holds the models. */
  partitions: Partition[];
  /** What the classes of codon positions share. */
  links: Required<CodonLinks>;
}

const NO_LINKS: Required<CodonLinks> = { substitution: false, frequencies: false, heterogeneity: false };

/** The scheme that a run of partitions of one alignment makes, when they are written without `codon`. */
function legacyScheme(partitions: Partition[]): CodonScheme | null {
  for (const [scheme, classes] of Object.entries(CODON_CLASSES)) {
    if (classes.length === partitions.length && classes.every((c, i) => sameRanges(partitions[i].sites, c.ranges))) {
      return scheme as CodonScheme;
    }
  }
  return null;
}

/** The partitions of a document as rows: the classes of a codon split together as one. */
export function partitionRows(doc: AnalysisDocument): PartitionRow[] {
  const rows: PartitionRow[] = [];
  const done = new Set<Partition>();
  for (const partition of doc.partitions) {
    if (done.has(partition)) continue;
    let members = [partition];
    let row: Omit<PartitionRow, 'partitions'> = {
      id: partition.id,
      name: partition.name,
      alignment: partition.alignment,
      ...(partition.sites ? { sites: partition.sites } : {}),
      scheme: 'none',
      links: NO_LINKS,
    };
    if (partition.codon) {
      const { group, name, sites, link } = partition.codon;
      members = doc.partitions.filter((p) => p.codon?.group === group && p.alignment === partition.alignment);
      row = {
        id: group,
        name,
        alignment: partition.alignment,
        ...(sites ? { sites } : {}),
        scheme: members.length === 2 ? '12+3' : '1+2+3',
        links: { ...NO_LINKS, ...link },
      };
    } else {
      // a split written before partitions carried `codon`: all the partitions of the alignment, by position
      const same = doc.partitions.filter((p) => p.alignment === partition.alignment && !p.codon);
      const scheme = same[0] === partition ? legacyScheme(same) : null;
      if (scheme) {
        members = same;
        const name = partition.name.includes('.') ? partition.name.slice(0, partition.name.lastIndexOf('.')) : '';
        row = { id: partition.alignment ?? 'partition', name, alignment: partition.alignment, scheme, links: NO_LINKS };
      }
    }
    for (const member of members) done.add(member);
    rows.push({ ...row, partitions: members });
  }
  return rows;
}

/** The sites of one class of codon positions within a partition's sites; null if those cannot be split by codon position. */
function codonSites(base: SiteRange[] | undefined, positions: SiteRange[]): SiteRange[] | null {
  if (!base || base.length === 0) return positions.map((r) => ({ ...r }));
  if (base.some((r) => r.every !== undefined && r.every > 1)) return null;
  // the first site of each range is at codon position 1
  return base.flatMap((range) =>
    positions.map((position) => ({ ...range, from: (range.from ?? 1) + (position.from ?? 1) - 1, every: 3 })),
  );
}

/** Whether a partition can be split by codon position: not when its sites are already every second or third site. */
export function canSplitByCodon(row: PartitionRow): boolean {
  return codonSites(row.sites, CODON_CLASSES['12+3'][0].ranges) !== null;
}

/** How an alignment is currently split by codon position ('custom' when its partitions are not all split the same way). */
export function codonSchemeOf(doc: AnalysisDocument, alignmentId: string): CodonScheme | 'custom' {
  const schemes = new Set(partitionRows(doc).filter((r) => r.alignment === alignmentId).map((r) => r.scheme));
  return schemes.size === 1 ? [...schemes][0] : 'custom';
}

/**
 * Split a partition by codon position, or undo the split. Each class of codon positions has a relative
 * rate of its own and, unless they are linked with `setCodonLinks`, parameters of its own for the
 * substitution model and for rate heterogeneity among sites; they keep sharing the clock.
 */
export function setRowCodonScheme(doc: AnalysisDocument, rowId: string, scheme: CodonScheme): void {
  const row = partitionRows(doc).find((r) => r.id === rowId);
  if (!row || row.scheme === scheme) return;
  if (scheme !== 'none' && !canSplitByCodon(row)) throw new Error(`"${row.name}" cannot be split by codon position`);
  const base = row.partitions[0];
  const index = doc.partitions.indexOf(base);
  const members = new Set(row.partitions);
  doc.partitions = doc.partitions.filter((p) => !members.has(p));
  const sole = doc.partitions.length === 0;
  // the models stay those of the first class; a model shared with another partition is copied, so
  // that the split does not reach into that partition
  const shared = (slot: 'substitution' | 'siteHeterogeneity'): boolean =>
    base[slot] !== null && doc.partitions.some((p) => p[slot] === base[slot]);

  const replacement: Partition[] = [];
  if (scheme === 'none') {
    replacement.push({
      id: uniquePartitionId(doc, row.id),
      name: row.name,
      alignment: row.alignment,
      ...(row.sites ? { sites: row.sites } : {}),
      substitution: base.substitution,
      siteHeterogeneity: base.siteHeterogeneity,
      clock: base.clock,
    });
  } else {
    const link = row.scheme === 'none' ? undefined : base.codon?.link;
    CODON_CLASSES[scheme].forEach((codonClass, i) => {
      const own = (slot: 'substitution' | 'siteHeterogeneity'): string | null => {
        const id = base[slot];
        return id === null ? null : i === 0 && !shared(slot) ? id : cloneInstance(doc, id);
      };
      const partition: Partition = {
        id: uniquePartitionId(doc, `${row.id}:${codonClass.label}`),
        name: sole && row.name === '' ? codonClass.label : sole ? codonClass.label : `${row.name}.${codonClass.label}`,
        alignment: row.alignment,
        sites: codonSites(row.sites, codonClass.ranges) as SiteRange[],
        codon: { group: row.id, name: row.name, ...(row.sites ? { sites: row.sites } : {}), ...(link ? { link } : {}) },
        substitution: own('substitution') as string,
        siteHeterogeneity: own('siteHeterogeneity'),
        clock: base.clock,
      };
      replacement.push(partition);
      // in place as they are made, so that the ids of the next are unique
      doc.partitions.splice(index + i, 0, partition);
    });
  }
  if (scheme === 'none') doc.partitions.splice(index, 0, ...replacement);
  finish(doc);
}

/**
 * Rename a partition. The classes of a codon split are named after it (`name.CP1`), and the models that
 * are named after their partitions follow, as do the XML ids that begin with those names.
 */
export function renamePartitionRow(doc: AnalysisDocument, rowId: string, name: string): void {
  const row = partitionRows(doc).find((r) => r.id === rowId);
  if (!row) return;
  if (row.scheme === 'none') {
    row.partitions[0].name = name;
  } else {
    row.partitions.forEach((partition, i) => {
      partition.name = `${name}.${CODON_CLASSES[row.scheme as Exclude<CodonScheme, 'none'>][i].label}`;
      // a split written before partitions carried `codon` is given it
      partition.codon = { ...(partition.codon ?? { group: row.id }), name };
    });
  }
  finish(doc);
}

/** Split every partition of an alignment by codon position, or undo the split. */
export function setCodonScheme(doc: AnalysisDocument, alignment: AlignmentInfo, scheme: CodonScheme): void {
  for (const row of partitionRows(doc).filter((r) => r.alignment === alignment.id)) setRowCodonScheme(doc, row.id, scheme);
}

/** Say what the classes of codon positions of a partition share. */
export function setCodonLinks(doc: AnalysisDocument, rowId: string, links: CodonLinks): void {
  const row = partitionRows(doc).find((r) => r.id === rowId);
  if (!row || row.scheme === 'none') return;
  for (const partition of row.partitions) {
    // a split written before partitions carried `codon` is given it
    const codon = partition.codon ?? { group: row.id, name: row.name };
    const link = { ...codon.link, ...links };
    const kept = Object.fromEntries(Object.entries(link).filter(([, shared]) => shared === true));
    partition.codon = { ...codon, link: kept };
    if (Object.keys(kept).length === 0) delete partition.codon.link;
  }
}

/**
 * The model instances that only stand for a parameter set: those of the second and later classes of
 * codon positions, which take their module and options from the first class. Each is mapped to the
 * instance it follows, with which of its parameters are that instance's own.
 */
export function codonFollowers(
  doc: AnalysisDocument,
): Map<string, { leader: string; shares: (parameter: string) => boolean }> {
  const followers = new Map<string, { leader: string; shares: (parameter: string) => boolean }>();
  for (const row of partitionRows(doc)) {
    const [first, ...rest] = row.partitions;
    for (const partition of rest) {
      if (partition.substitution !== first.substitution) {
        followers.set(partition.substitution, {
          leader: first.substitution,
          shares: (name) => (name === 'frequencies' ? row.links.frequencies : row.links.substitution),
        });
      }
      if (partition.siteHeterogeneity !== null && first.siteHeterogeneity !== null && partition.siteHeterogeneity !== first.siteHeterogeneity) {
        followers.set(partition.siteHeterogeneity, { leader: first.siteHeterogeneity, shares: () => row.links.heterogeneity });
      }
    }
  }
  return followers;
}

/** Choose (or, with null, remove) the model of rate heterogeneity among sites of a partition, for all its codon classes. */
export function setRowSiteHeterogeneity(doc: AnalysisDocument, rowId: string, moduleId: string | null): void {
  const row = partitionRows(doc).find((r) => r.id === rowId);
  if (!row) return;
  if (row.partitions.length === 1) {
    setSiteHeterogeneity(doc, row.partitions[0].substitution, moduleId);
    return;
  }
  for (const partition of row.partitions) {
    if (moduleId === null) partition.siteHeterogeneity = null;
    else if (partition.siteHeterogeneity !== null) setInstanceModule(doc, partition.siteHeterogeneity, moduleId);
    else {
      const id = newInstanceId(doc, 'siteHeterogeneity');
      doc.components.push({ id, slot: 'siteHeterogeneity', module: moduleId, name: id, options: {} });
      partition.siteHeterogeneity = id;
    }
  }
  finish(doc);
}

/** Make every codon class of a partition use another partition's clock, or (with null) a copy of its own. */
export function setRowClock(doc: AnalysisDocument, rowId: string, clockId: string | null): void {
  const row = partitionRows(doc).find((r) => r.id === rowId);
  if (!row) return;
  const members = new Set(row.partitions);
  const current = row.partitions[0].clock;
  if (clockId === null) {
    if (!doc.partitions.some((p) => !members.has(p) && p.clock === current)) return;
    clockId = cloneInstance(doc, current);
  }
  for (const partition of row.partitions) partition.clock = clockId;
  finish(doc);
}

/** Make a partition share another partition's substitution model (with its rate heterogeneity) or clock. */
export function linkPartition(
  doc: AnalysisDocument,
  partitionId: string,
  slot: 'substitution' | 'clock',
  instanceId: string,
): void {
  const partition = doc.partitions.find((p) => p.id === partitionId);
  if (!partition || partition[slot] === instanceId) return;
  const other = doc.partitions.find((p) => p !== partition && p[slot] === instanceId);
  if (!other) throw new Error(`No partition uses the model "${instanceId}"`);
  partition[slot] = instanceId;
  if (slot === 'substitution') partition.siteHeterogeneity = other.siteHeterogeneity;
  finish(doc);
}

/** Give a partition its own copy of a model it currently shares with other partitions. */
export function unlinkPartition(doc: AnalysisDocument, partitionId: string, slot: 'substitution' | 'clock'): void {
  const partition = doc.partitions.find((p) => p.id === partitionId);
  if (!partition || !doc.partitions.some((p) => p !== partition && p[slot] === partition[slot])) return;
  partition[slot] = cloneInstance(doc, partition[slot]);
  if (slot === 'substitution' && partition.siteHeterogeneity !== null) {
    partition.siteHeterogeneity = cloneInstance(doc, partition.siteHeterogeneity);
  }
  finish(doc);
}

/** Change the module of a model instance, resetting its options. */
export function setInstanceModule(doc: AnalysisDocument, instanceId: string, moduleId: string): void {
  const instance = doc.components.find((c) => c.id === instanceId);
  if (instance && instance.module !== moduleId) {
    instance.module = moduleId;
    instance.options = {};
  }
}

/** Choose (or, with null, remove) the rate heterogeneity model that goes with a substitution model. */
export function setSiteHeterogeneity(doc: AnalysisDocument, substitutionId: string, moduleId: string | null): void {
  const partitions = doc.partitions.filter((p) => p.substitution === substitutionId);
  if (partitions.length === 0) return;
  const current = partitions[0].siteHeterogeneity;
  if (moduleId === null) {
    for (const p of partitions) p.siteHeterogeneity = null;
  } else if (current !== null) {
    setInstanceModule(doc, current, moduleId);
  } else {
    const id = newInstanceId(doc, 'siteHeterogeneity');
    doc.components.push({ id, slot: 'siteHeterogeneity', module: moduleId, name: id, options: {} });
    for (const p of partitions) p.siteHeterogeneity = id;
  }
  finish(doc);
}
