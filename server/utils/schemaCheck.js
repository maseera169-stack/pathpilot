// Tiny hand-written validation helper shared by every agent. It COLLECTS all problems (instead of throwing on the
// first) so the whole list can be fed back to the model for one corrective retry. No dependencies.
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function createCheck() {
  const errors = [];
  const err = (path, msg) => { errors.push(`${path}: ${msg}`); };
  const c = {
    errors,
    err,
    obj(path, v) {
      if (!isObj(v)) { err(path, 'must be an object'); return {}; }
      return v;
    },
    str(path, v, { min = 1, max = 1000 } = {}) {
      if (typeof v !== 'string') { err(path, 'must be a string'); return ''; }
      const s = v.replace(/[ \t]+/g, ' ').trim();
      if (s.length < min) err(path, min <= 1 ? 'must not be empty' : `must be at least ${min} characters`);
      else if (s.length > max) err(path, `must be at most ${max} characters (it has ${s.length})`);
      return s;
    },
    nullableStr(path, v, opts) {
      if (v === null || v === undefined) return null;
      return c.str(path, v, opts);
    },
    // Never echoes the offending value back: it came from the model (or the student) and is not trusted.
    enumOf(path, v, allowed) {
      if (!allowed.includes(v)) { err(path, `must be exactly one of: ${allowed.join(', ')}`); return null; }
      return v;
    },
    int(path, v, { min = -Infinity, max = Infinity } = {}) {
      if (!Number.isInteger(v)) { err(path, 'must be a whole number (not a string)'); return null; }
      if (v < min || v > max) err(path, `must be between ${min} and ${max}`);
      return v;
    },
    list(path, v, mapItem, { min = 0, max = 20 } = {}) {
      if (!Array.isArray(v)) { err(path, 'must be an array'); return []; }
      if (v.length < min) err(path, `must contain at least ${min} item${min > 1 ? 's' : ''} (it has ${v.length})`);
      if (v.length > max) err(path, `must contain at most ${max} items (it has ${v.length})`);
      return v.slice(0, max).map((x, i) => mapItem(x, `${path}[${i}]`));
    },
    strList(path, v, { min = 0, max = 10, itemMin = 3, itemMax = 300 } = {}) {
      return c.list(path, v, (x, p) => c.str(p, x, { min: itemMin, max: itemMax }), { min, max });
    },
  };
  return c;
}
