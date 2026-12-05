import { isDeepStrictEqual } from "node:util";

export class DrawingInputError extends Error {}

type Element = Record<string, unknown>;

const TYPES = new Set([
  "rectangle", "diamond", "ellipse", "text", "line", "arrow", "freedraw",
  "image", "frame", "magicframe", "iframe", "embeddable",
]);

const has = (object: Element, key: string) => Object.prototype.hasOwnProperty.call(object, key);
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const positive = (value: unknown): value is number => finite(value) && value > 0;
const nonce = () => Math.floor(Math.random() * 0x7fffffff) + 1;

function idOf(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new DrawingInputError(`${label} needs a nonempty string id`);
  }
  return value;
}

function pointsOf(value: unknown, label: string): number[][] {
  if (!Array.isArray(value) || value.length < 2 ||
      !value.every((point) => Array.isArray(point) && point.length === 2 && point.every(finite))) {
    throw new DrawingInputError(`${label}.points must contain at least two finite [x, y] pairs`);
  }
  const points = value as number[][];
  if (points.every(([x, y]) => x === points[0][0] && y === points[0][1])) {
    throw new DrawingInputError(`${label}.points must span a visible distance`);
  }
  return points;
}

function validate(element: Element, label: string): void {
  idOf(element.id, label);
  if (typeof element.type !== "string" || !TYPES.has(element.type)) {
    throw new DrawingInputError(`${label}.type must be a supported Excalidraw element type`);
  }
  if (element.isDeleted === true) {
    throw new DrawingInputError(`${label} is deleted; use removeIds to delete an element`);
  }
  if (!finite(element.x) || !finite(element.y)) {
    throw new DrawingInputError(`${label}.x and .y must be finite numbers`);
  }
  if (!finite(element.angle) || !finite(element.strokeWidth) || element.strokeWidth < 0 ||
      !finite(element.roughness) || (element.roughness as number) < 0 ||
      !finite(element.opacity) || (element.opacity as number) < 0 || (element.opacity as number) > 100 ||
      !Array.isArray(element.groupIds) || !element.groupIds.every((id) => typeof id === "string") ||
      (element.isDeleted !== undefined && typeof element.isDeleted !== "boolean")) {
    throw new DrawingInputError(`${label} has malformed native style or grouping fields`);
  }

  if (element.type === "line" || element.type === "arrow" || element.type === "freedraw") {
    const points = pointsOf(element.points, label);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [x, y] of points) {
      minX = Math.min(minX, x); minY = Math.min(minY, y);
      maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
    }
    const width = maxX - minX;
    const height = maxY - minY;
    if (!finite(width) || !finite(height)) {
      throw new DrawingInputError(`${label}.points have invalid geometry`);
    }
    element.width = width;
    element.height = height;
    if (element.type === "freedraw" &&
        (!Array.isArray(element.pressures) ||
         (element.pressures.length !== 0 && element.pressures.length !== points.length) ||
         !element.pressures.every((pressure) => finite(pressure) && pressure >= 0 && pressure <= 1))) {
      throw new DrawingInputError(`${label}.pressures must be empty or match points, with values from 0 to 1`);
    }
  } else if (!positive(element.width) || !positive(element.height)) {
    throw new DrawingInputError(`${label}.width and .height must be positive finite numbers`);
  }

  if (element.type === "text") {
    if (typeof element.text !== "string" || !element.text.trim() ||
        typeof element.originalText !== "string" || !element.originalText.trim()) {
      throw new DrawingInputError(`${label}.text must contain visible text`);
    }
    if (!positive(element.fontSize) || !positive(element.lineHeight)) {
      throw new DrawingInputError(`${label}.fontSize and .lineHeight must be positive finite numbers`);
    }
  }
  if (element.type === "image") {
    if (typeof element.fileId !== "string" || !element.fileId.trim()) {
      throw new DrawingInputError(`${label}.fileId must reference an uploaded image`);
    }
    if (!Array.isArray(element.scale) || element.scale.length !== 2 ||
        !element.scale.every((scale) => finite(scale) && scale !== 0)) {
      throw new DrawingInputError(`${label}.scale must contain two nonzero finite numbers`);
    }
  }
}

function stampVersion(element: Element, previous?: Element): void {
  element.version = previous ? (Number.isSafeInteger(previous.version) && (previous.version as number) > 0
    ? (previous.version as number) + 1 : 1) : 1;
  let nextNonce = nonce();
  while (previous && nextNonce === previous.versionNonce) nextNonce = nonce();
  element.versionNonce = nextNonce;
  element.updated = Date.now();
}

function prepare(source: Element, label: string, previous?: Element): Element {
  idOf(source.id, label);
  const type = source.type;
  if (typeof type !== "string" || !TYPES.has(type)) {
    throw new DrawingInputError(`${label}.type must be a supported Excalidraw element type`);
  }
  const fontSize = has(source, "fontSize") ? source.fontSize : 20;
  const text = has(source, "text") ? source.text : source.originalText;
  const textLines = typeof text === "string" ? text.split("\n") : [];
  const textWidth = type === "text" && typeof fontSize === "number"
    ? textLines.reduce((max, line) => Math.max(max, line.length), 1) * fontSize * 0.6
    : undefined;
  const textHeight = type === "text" && typeof fontSize === "number"
    ? Math.max(1, textLines.length) * fontSize * 1.25
    : undefined;
  const defaults: Element = {
    index: null, isDeleted: false,
    strokeColor: "#1e1e1e", backgroundColor: "transparent", fillStyle: "solid",
    strokeWidth: 2, strokeStyle: "solid", roundness: null, roughness: 1, opacity: 100,
    angle: 0, seed: nonce(), groupIds: [], frameId: null, boundElements: null,
    link: null, locked: false,
    ...(type === "text" ? {
      fontSize, fontFamily: 5, textAlign: "left", verticalAlign: "top",
      containerId: null, autoResize: true, lineHeight: 1.25,
      width: textWidth, height: textHeight,
    } : {}),
    ...(type === "line" || type === "arrow" ? {
      lastCommittedPoint: null, startBinding: null, endBinding: null,
      startArrowhead: null, endArrowhead: type === "arrow" ? "arrow" : null,
      ...(type === "arrow" ? { elbowed: false } : {}),
    } : {}),
    ...(type === "image" ? { status: "saved", scale: [1, 1], crop: null } : {}),
    ...(type === "freedraw" ? { pressures: [], simulatePressure: true, lastCommittedPoint: null } : {}),
    ...(type === "frame" || type === "magicframe" ? { name: null } : {}),
    ...source,
  };
  if (type === "text") {
    if (!has(source, "text") && has(source, "originalText")) defaults.text = source.originalText;
    if (!has(source, "originalText")) defaults.originalText = defaults.text;
  }
  stampVersion(defaults, previous);
  validate(defaults, label);
  return defaults;
}

export function prepareElements(input: Record<string, unknown>[]): Record<string, unknown>[] {
  const ids = new Set<string>();
  return input.map((element, index) => {
    const prepared = prepare(element, `elements[${index}]`);
    const id = prepared.id as string;
    if (ids.has(id)) throw new DrawingInputError(`duplicate element id: ${id}`);
    ids.add(id);
    return prepared;
  });
}

const geometryFields = ["x", "y", "width", "height", "angle", "points"];
const endpointFields = ["startBinding", "endBinding"] as const;

function referenceId(value: unknown, key: string): string | undefined {
  if (typeof value !== "object" || value === null) return;
  const id = (value as Element)[key];
  return typeof id === "string" ? id : undefined;
}

function bindingTargets(element: Element): string[] {
  const targets = element.type === "text"
    ? [element.containerId]
    : endpointFields.map((field) => referenceId(element[field], "elementId"));
  return targets.filter((id): id is string => typeof id === "string");
}

function geometryChanged(before: Element, after: Element, fields = geometryFields): boolean {
  return fields.some((field) => !isDeepStrictEqual(before[field], after[field]));
}

function endpoint(element: Element, field: typeof endpointFields[number]): unknown {
  if (!Array.isArray(element.points)) return;
  return field === "startBinding" ? element.points[0] : element.points.at(-1);
}

function dependentGeometryChanged(before: Element, after: Element, patch: Element, target: string): boolean {
  if (after.type === "text") {
    return geometryFields.some((field) => has(patch, field) && geometryChanged(before, after, [field]));
  }
  if (["x", "y"].some((field) => has(patch, field) && geometryChanged(before, after, [field]))) return true;
  return has(patch, "points") && endpointFields.every((field) =>
    referenceId(before[field], "elementId") !== target ||
    referenceId(after[field], "elementId") !== target ||
    !isDeepStrictEqual(endpoint(before, field), endpoint(after, field)),
  );
}

export function patchElements(
  current: readonly Record<string, unknown>[],
  upserts: Record<string, unknown>[],
  removeIds: string[],
): Record<string, unknown>[] {
  const existing = new Map<string, Element>();
  const order = current.map((element, index) => {
    const id = idOf(element.id, `current[${index}]`);
    if (existing.has(id)) throw new DrawingInputError(`duplicate current element id: ${id}`);
    existing.set(id, element);
    return id;
  });
  const removed = new Set<string>();
  removeIds.forEach((value, index) => {
    const id = idOf(value, `removeIds[${index}]`);
    if (removed.has(id)) throw new DrawingInputError(`duplicate remove id: ${id}`);
    if (!existing.has(id)) throw new DrawingInputError(`cannot remove unknown element id: ${id}`);
    removed.add(id);
  });
  const updates = new Map<string, Element>();
  const submitted = new Map<string, Element>();
  upserts.forEach((patch, index) => {
    const label = `upserts[${index}]`;
    const id = idOf(patch.id, label);
    if (updates.has(id) || removed.has(id)) throw new DrawingInputError(`duplicate operation for element id: ${id}`);
    const old = existing.get(id);
    if (old && has(patch, "type") && patch.type !== old.type) {
      throw new DrawingInputError(`${label}.type cannot change an existing element's type`);
    }
    if (old && has(patch, "isDeleted") && patch.isDeleted !== false) {
      throw new DrawingInputError(`${label}: use removeIds to delete an element`);
    }
    if (old && (old.type === "line" || old.type === "arrow" || old.type === "freedraw") &&
        !has(patch, "points") && (has(patch, "width") || has(patch, "height"))) {
      throw new DrawingInputError(`${label}: update points to resize a linear element`);
    }
    const merged = old ? { ...old, ...patch } : patch;
    if (old?.type === "text") {
      if (has(patch, "text") && !has(patch, "originalText")) merged.originalText = patch.text;
      if (has(patch, "originalText") && !has(patch, "text")) merged.text = patch.originalText;
      if ((has(patch, "text") || has(patch, "originalText") || has(patch, "fontSize")) && old.autoResize !== false && !old.containerId) {
        if (!has(patch, "width")) delete merged.width;
        if (!has(patch, "height")) delete merged.height;
      }
    }
    updates.set(id, prepare(merged, label, old));
    submitted.set(id, patch);
  });
  for (const [id, element] of existing) {
    if (element.type !== "text" || typeof element.containerId !== "string" ||
        !removed.has(element.containerId) || removed.has(id)) continue;
    const update = updates.get(id);
    if (!update) {
      removed.add(id);
    } else if (!has(submitted.get(id)!, "containerId") ||
               (update.containerId !== null && typeof update.containerId !== "string") ||
               update.containerId === element.containerId) {
      throw new DrawingInputError(
        `Cannot update bound text ${id} while deleting container ${element.containerId}; set containerId to null, reparent it, or use removeIds for the text`,
      );
    }
  }

  const result = new Map<string, Element>();
  for (const id of order) {
    if (!removed.has(id)) result.set(id, updates.get(id) ?? existing.get(id)!);
  }
  for (const [id, element] of updates) if (!existing.has(id)) result.set(id, element);

  function applyInferred(id: string, fields: Element): void {
    const element = result.get(id)!;
    const updated = { ...element, ...fields };
    if (element === existing.get(id)) stampVersion(updated, element);
    result.set(id, updated);
  }

  const stale = new Map<string, string[]>();
  for (const [id, element] of result) {
    const patch = submitted.get(id);
    const old = existing.get(id);
    const inferred: Element = {};
    for (const field of [...endpointFields, "frameId"] as const) {
      const target = field === "frameId" ? element.frameId : referenceId(element[field], "elementId");
      if (typeof target !== "string" || !removed.has(target)) continue;
      if (patch && has(patch, field)) {
        throw new DrawingInputError(`Element ${id} explicitly sets ${field} to deleted element ${target}; clear it or select a surviving target`);
      }
      inferred[field] = null;
    }

    if (Array.isArray(element.boundElements)) {
      const bindings = element.boundElements.filter((binding) => {
        const target = referenceId(binding, "id");
        return target === undefined || !removed.has(target);
      });
      if (bindings.length !== element.boundElements.length) {
        if (patch && has(patch, "boundElements")) {
          throw new DrawingInputError(`Element ${id} explicitly includes a deleted ID in boundElements; remove that entry`);
        }
        inferred.boundElements = bindings;
      }
    }
    if (Object.keys(inferred).length) applyInferred(id, inferred);

    const next = result.get(id)!;
    const targets = bindingTargets(next);
    for (const target of new Set(targets)) {
      const targetElement = result.get(target);
      if (!targetElement && (removed.has(target) || !old || !bindingTargets(old).includes(target))) {
        throw new DrawingInputError(`Element ${id} binds to missing element ${target}; clear the binding or select a surviving target`);
      }
      if (targetElement && next.type === "text" && (!old || old.containerId !== target) &&
          !["rectangle", "diamond", "ellipse", "arrow"].includes(targetElement.type as string)) {
        throw new DrawingInputError(`Element ${target} cannot contain bound text ${id}`);
      }
      const oldTarget = existing.get(target);
      if (!old || !bindingTargets(old).includes(target) || !oldTarget || !targetElement ||
          !geometryChanged(oldTarget, targetElement)) continue;
      if (!patch || !dependentGeometryChanged(old, next, patch, target)) {
        const dependents = stale.get(target) ?? [];
        dependents.push(`${id} (${element.type === "text" ? "text geometry" : "arrow points or position"})`);
        stale.set(target, dependents);
      }
    }
  }

  if (stale.size) {
    const details = [...stale].map(([id, dependents]) => `${id} → ${dependents.join(", ")}`).join("; ");
    throw new DrawingInputError(
      `Geometry changes require dependent geometry updates for ${details}. Supply upserts with changed geometry or explicit detach/rebind fields, or list the dependents in removeIds.`,
    );
  }

  for (const [id, patch] of submitted) {
    const element = result.get(id)!;
    const old = existing.get(id);
    const fields = element.type === "text" ? ["containerId"] : endpointFields;
    if (!fields.some((field) => has(patch, field))) continue;
    const previousTargets = old ? bindingTargets(old) : [];
    const targets = bindingTargets(element);
    for (const target of new Set([...previousTargets, ...targets])) {
      const container = result.get(target);
      const attached = targets.includes(target);
      if (!container || attached === previousTargets.includes(target)) continue;
      const bindings = Array.isArray(container.boundElements) ? container.boundElements : [];
      const listed = bindings.some((binding) => referenceId(binding, "id") === id);
      if (listed === attached) continue;
      const containerPatch = submitted.get(target);
      if (containerPatch && has(containerPatch, "boundElements")) {
        throw new DrawingInputError(`Element ${target}.boundElements conflicts with the binding update for ${id}`);
      }
      applyInferred(target, {
        boundElements: attached
          ? [...bindings, { id, type: element.type }]
          : bindings.filter((binding) => referenceId(binding, "id") !== id),
      });
    }
  }

  return [...result.values()];
}
