// Merge only changes whose ownership is unambiguous. Arrays without stable
// unique IDs, and concurrent changes to array order or membership, stay atomic.
const missing = Symbol("missing");
const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
const equal = (a, b) => a === b || (a !== missing && b !== missing && JSON.stringify(a) === JSON.stringify(b));
const own = (value, key) => Object.hasOwn(value, key) ? value[key] : missing;

function stableIds(values) {
  if (!values.every(value => object(value) && typeof value.id === "string" && value.id)) return null;
  const ids = values.map(value => value.id);
  return new Set(ids).size === ids.length ? ids : null;
}

export function recoverConfigurationDraft(base, local, remote) {
  if (!object(base) || !object(local) || !object(remote) ||
      typeof base.schemaVersion !== "string" || local.schemaVersion !== base.schemaVersion ||
      remote.schemaVersion !== base.schemaVersion || !Number.isSafeInteger(base.revision) ||
      base.revision < 1 || local.revision !== base.revision ||
      !Number.isSafeInteger(remote.revision) || remote.revision <= base.revision) {
    return { ok: false, conflicts: ["revision"] };
  }
  const conflicts = [];
  function merge(b, l, r, path) {
    if (equal(l, b)) return r;
    if (equal(r, b) || equal(l, r)) return l;
    if (object(b) && object(l) && object(r)) {
      const result = {};
      for (const key of new Set([...Object.keys(b), ...Object.keys(l), ...Object.keys(r)])) {
        const value = merge(own(b, key), own(l, key), own(r, key), [...path, key]);
        if (value !== missing) Object.defineProperty(result, key, { value, enumerable: true, writable: true, configurable: true });
      }
      return result;
    }
    if (Array.isArray(b) && Array.isArray(l) && Array.isArray(r)) {
      const bi = stableIds(b), li = stableIds(l), ri = stableIds(r);
      if (bi && equal(bi, li) && equal(bi, ri)) {
        return b.map((value, index) => merge(value, l[index], r[index], [...path, bi[index]]));
      }
    }
    conflicts.push(path.join(".") || "configuration");
    return l;
  }
  const candidate = merge(base, { ...local, revision: base.revision },
    { ...remote, revision: base.revision }, []);
  if (conflicts.length) return { ok: false, conflicts };
  return { ok: true, candidate: structuredClone({ ...candidate, revision: remote.revision }), conflicts: [] };
}
