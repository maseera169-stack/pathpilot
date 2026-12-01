export const LEVELS = ['Beginner', 'Intermediate', 'Advanced'];

const clean = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '');

// [{name, level}] -> deduplicated, validated list, or { error }
export function cleanLeveled(list, label, maxItems = 40) {
  if (!Array.isArray(list)) return { error: `${label} must be a list.` };
  if (list.length > maxItems) return { error: `${label}: at most ${maxItems} entries.` };
  const seen = new Set();
  const value = [];
  for (const item of list) {
    const name = clean(item?.name);
    if (!name || name.length > 50) return { error: `${label}: each entry needs a name of up to 50 characters.` };
    if (!LEVELS.includes(item?.level)) return { error: `${label}: choose a proficiency level for "${name}".` };
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    value.push({ name, level: item.level });
  }
  return { value };
}

export function cleanTags(list, label, maxItems = 20) {
  if (!Array.isArray(list)) return { error: `${label} must be a list.` };
  if (list.length > maxItems) return { error: `${label}: at most ${maxItems} entries.` };
  const seen = new Set();
  const value = [];
  for (const item of list) {
    const tag = clean(item);
    if (!tag || tag.length > 50) return { error: `${label}: each entry must be 1–50 characters.` };
    const key = tag.toLowerCase();
    if (!seen.has(key)) { seen.add(key); value.push(tag); }
  }
  return { value };
}

export function cleanAcademic({ name, department, semester }) {
  const errors = {};
  const n = clean(name), d = clean(department), s = Number(semester);
  if (!n) errors.name = 'Enter your full name.'; else if (n.length > 100) errors.name = 'Name is too long.';
  if (!d) errors.department = 'Enter your department.'; else if (d.length > 100) errors.department = 'Department is too long.';
  if (!Number.isInteger(s) || s < 1 || s > 12) errors.semester = 'Semester must be between 1 and 12.';
  return Object.keys(errors).length ? { errors } : { value: { name: n, department: d, semester: s } };
}

// Completion is computed only from fields that actually exist on the record.
export function computeCompletion(s) {
  const items = [
    { key: 'academic', label: 'Academic details', done: !!(s.name && s.department && s.semester) },
    { key: 'skills', label: 'Technical skills', done: s.skills?.length > 0 },
    { key: 'languages', label: 'Programming languages', done: s.programmingLanguages?.length > 0 },
    { key: 'interests', label: 'Areas of interest', done: s.interests?.length > 0 },
    { key: 'experience', label: 'Project experience', done: !!s.projectExperience?.trim() },
  ];
  const done = items.filter((i) => i.done).length;
  return { percent: Math.round((done / items.length) * 100), items };
}
