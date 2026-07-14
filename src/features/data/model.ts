/**
 * Content-model indexer — the schema-level analog of the entry `buildGraph`.
 *
 * Nodes are content **types**; edges are **reference-field relationships**
 * between them (a type → the types its Entry-reference fields may link to,
 * from each field's `validations.linkContentType`). This is what the Graph
 * view's Model mode renders — a Visual-Modeler-style map of the content model.
 */
import type { ContentTypeField, ContentTypeRecord } from './types';

export interface ModelTypeNode {
  id: string;
  name: string;
  fieldCount: number;
  /** How many of the fields are Entry references (constrained or not). */
  refFieldCount: number;
  fields: ContentTypeField[];
}

export interface ModelEdge {
  /** Source content-type id. */
  from: string;
  /** Target content-type id. */
  to: string;
  /** The field on `from` that produced the (first) edge to `to`. */
  field: string;
}

export interface ContentModelGraph {
  nodes: Map<string, ModelTypeNode>;
  edges: ModelEdge[];
}

/** A field that points at other entries (single ref or array of refs). */
function isEntryReference(field: ContentTypeField): boolean {
  return field.linkType === 'Entry';
}

export function buildModelGraph(types: ContentTypeRecord[]): ContentModelGraph {
  const nodes = new Map<string, ModelTypeNode>();
  for (const ct of types) {
    nodes.set(ct.id, {
      id: ct.id,
      name: ct.name,
      fieldCount: ct.fields.length,
      refFieldCount: ct.fields.filter(isEntryReference).length,
      fields: ct.fields,
    });
  }

  const edges: ModelEdge[] = [];
  const seen = new Set<string>(); // `${from}→${to}` — one edge per type pair
  for (const ct of types) {
    for (const field of ct.fields) {
      if (!isEntryReference(field)) continue;
      for (const target of field.linkContentTypes) {
        if (target === ct.id) continue; // skip self-references (shown in the field list, not as a loop)
        if (!nodes.has(target)) continue; // respect observation scope — only edges between visible types
        const key = `${ct.id}→${target}`;
        if (seen.has(key)) continue;
        seen.add(key);
        edges.push({ from: ct.id, to: target, field: field.id });
      }
    }
  }

  return { nodes, edges };
}
