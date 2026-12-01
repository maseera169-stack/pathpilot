import { cleanTags, cleanLeveled } from './sanitize.js';

export const PROJECT_TYPES = ['individual', 'team'];
const str = (v) => (typeof v === 'string' ? v.trim() : '');
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

export const MAX_TEAMMATES = 6;
export const WEEKS_RANGE = [1, 52];
export const HOURS_RANGE = [1, 60];

// Accepts a whole number or a numeric string (form inputs). null/''/undefined mean "not provided".
// Anything else (objects, arrays, 12.5, "abc") returns NaN so it is rejected instead of stored.
function wholeNumber(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isInteger(v) ? v : NaN;
  if (typeof v === 'string' && /^\d{1,3}$/.test(v.trim())) return Number(v.trim());
  return NaN;
}

function cleanTeammates(list) {
  if (!Array.isArray(list)) return { error: 'Team members must be a list.' };
  if (list.length > MAX_TEAMMATES) return { error: `You can add at most ${MAX_TEAMMATES} teammates.` };
  const seen = new Set();
  const value = [];
  for (const [i, m] of list.entries()) {
    const at = `Teammate ${i + 1}`;
    if (!m || typeof m !== 'object' || Array.isArray(m)) return { error: `${at}: invalid entry.` };
    const name = str(m.name).replace(/\s+/g, ' ');
    if (!name || name.length > 60) return { error: `${at}: enter a name of up to 60 characters.` };
    if (seen.has(name.toLowerCase())) return { error: `Two teammates are named "${name}". Use different names.` };
    seen.add(name.toLowerCase());
    const hours = wholeNumber(m.hoursPerWeek);
    if (hours === null || Number.isNaN(hours) || hours < HOURS_RANGE[0] || hours > HOURS_RANGE[1])
      return { error: `${name}: hours per week must be a whole number from ${HOURS_RANGE[0]} to ${HOURS_RANGE[1]}.` };
    const skills = cleanLeveled(m.skills ?? [], `${name}'s skills`, 20);
    if (skills.error) return { error: skills.error };
    value.push({ name, hoursPerWeek: hours, skills: skills.value });
  }
  return { value };
}

// Planning inputs: project length, the owner's weekly hours, and teammates.
// A key that is ABSENT from the body is left out of `value`, so older clients that never send these fields
// cannot wipe planning data. A key sent as null/'' clears it. `require` (used by the planning editor) demands completeness.
export function cleanPlanning(body = {}, { projectType = 'individual', require = false } = {}) {
  const errors = {}, value = {};

  if (has(body, 'totalWeeks') || require) {
    const w = wholeNumber(body.totalWeeks);
    if (Number.isNaN(w) || (w !== null && (w < WEEKS_RANGE[0] || w > WEEKS_RANGE[1]))) errors.totalWeeks = `Total weeks must be a whole number from ${WEEKS_RANGE[0]} to ${WEEKS_RANGE[1]}.`;
    else if (w === null && require) errors.totalWeeks = 'Enter how many weeks you have for the project.';
    else value.totalWeeks = w;
  }

  if (has(body, 'ownerHoursPerWeek') || require) {
    const h = wholeNumber(body.ownerHoursPerWeek);
    if (Number.isNaN(h) || (h !== null && (h < HOURS_RANGE[0] || h > HOURS_RANGE[1]))) errors.ownerHoursPerWeek = `Your hours per week must be a whole number from ${HOURS_RANGE[0]} to ${HOURS_RANGE[1]}.`;
    else if (h === null && require) errors.ownerHoursPerWeek = 'Enter how many hours per week you can work on this project.';
    else value.ownerHoursPerWeek = h;
  }

  const teamSent = has(body, 'teamMembers');
  if (teamSent || require) {
    const t = cleanTeammates(teamSent ? body.teamMembers : []);
    if (t.error) errors.teamMembers = t.error;
    else if (projectType === 'individual' && t.value.length) errors.teamMembers = 'Choose "Team" as the project type to add teammates, or remove them.';
    else if (projectType === 'team' && require && t.value.length === 0) errors.teamMembers = 'Add at least one teammate, or change the project type to Individual.';
    else value.teamMembers = t.value;
  } else if (body.projectType === 'individual') {
    value.teamMembers = []; // switching to Individual without sending a list clears any old teammates
  }

  return Object.keys(errors).length ? { errors } : { value };
}

// Drafts only need a title; a submission needs every field filled in properly.
export function cleanProject(body = {}, { submit = false } = {}) {
  const errors = {};
  const title = str(body.title).replace(/\s+/g, ' ');
  const description = str(body.description);
  const problemStatement = str(body.problemStatement);
  const domain = str(body.domain).replace(/\s+/g, ' ');
  const expectedOutcomes = str(body.expectedOutcomes);
  const projectType = body.projectType ?? 'individual';

  if (title.length < 3) errors.title = 'Enter a project title of at least 3 characters.';
  else if (title.length > 120) errors.title = 'Title can be up to 120 characters.';
  if (description.length > 3000) errors.description = 'Description can be up to 3000 characters.';
  if (problemStatement.length > 2000) errors.problemStatement = 'Problem statement can be up to 2000 characters.';
  if (expectedOutcomes.length > 2000) errors.expectedOutcomes = 'Expected outcomes can be up to 2000 characters.';
  if (domain.length > 50) errors.domain = 'Domain can be up to 50 characters.';
  if (!PROJECT_TYPES.includes(projectType)) errors.projectType = 'Choose individual or team.';

  const tech = cleanTags(body.preferredTechnologies ?? [], 'Preferred technologies');
  if (tech.error) errors.preferredTechnologies = tech.error;

  if (submit) {
    if (!errors.description && description.length < 30) errors.description = 'Describe the project in at least 30 characters.';
    if (!errors.problemStatement && problemStatement.length < 20) errors.problemStatement = 'Explain the problem in at least 20 characters.';
    if (!errors.domain && !domain) errors.domain = 'Choose or enter a project domain.';
    if (!errors.preferredTechnologies && tech.value.length < 1) errors.preferredTechnologies = 'Add at least one preferred technology.';
    if (!errors.expectedOutcomes && expectedOutcomes.length < 20) errors.expectedOutcomes = 'Describe the expected outcomes in at least 20 characters.';
  }

  // Planning fields are optional here (submission of older-style requests keeps working);
  // they are required later, when a blueprint is generated.
  const planning = PROJECT_TYPES.includes(projectType) ? cleanPlanning(body, { projectType }) : { value: {} };
  if (planning.errors) Object.assign(errors, planning.errors);

  if (Object.keys(errors).length) return { errors };
  return { value: { title, description, problemStatement, domain, preferredTechnologies: tech.value, expectedOutcomes, projectType, ...planning.value } };
}
