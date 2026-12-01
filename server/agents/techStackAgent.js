// Agent 3 of 4: Technology Stack Recommendation. Independent module following the Feasibility and Scope agents.
//
// STAGE 3.1: input structure, output schema and deterministic validation.
// STAGE 3.2 (end of this file): buildPrompt() (prompt in prompts/techStack.js), the scope gate and run() through the shared
// agentRunner (schema validation + corrective retries), exactly as the Scope agent does it.
// STAGE 3.3B: deterministic recommendation rules (checkRecommendation): generic names, layer and technology compatibility,
// skill-fit evidence, learning hours vs capacity, unnecessary complexity, scope categories and feature references.
// They rely on a small built-in list of well-known technologies; a name that is not listed is not judged by the list rules.
// Still NOT here: database persistence, Blueprint orchestration, full MVP coverage and preferredTechnologies (prompt-only).
//
// The agent consumes the VALIDATED outputs of the Feasibility and Scope agents and never modifies those agents.
import { createCheck } from '../utils/schemaCheck.js';
import { buildProjectContext } from './context.js';
import { validate as validateFeasibility } from './feasibilityAgent.js';
import { validate as validateScope, timeBudget, scopeMode, gateOutput as scopeGateOutput } from './scopeAgent.js';
import { SYSTEM, buildUser } from '../prompts/techStack.js';
import { runAgent, AgentInputError } from '../services/agentRunner.js';

export const KEY = 'techStack'; // matches Blueprint.BLUEPRINT_AGENTS and the storage slot Blueprint.outputs.techStack
export const NAME = 'Technology Stack Recommendation Agent';
export const STACK_STATUSES = ['recommended', 'not_recommended'];

// ---- vocabulary of the output schema ------------------------------------------------------------------------------
export const LAYERS = ['frontend', 'backend', 'database', 'aiMl', 'deployment']; // aiMl is null when AI/ML is not relevant
export const SKILL_FITS = ['team_has_skill', 'partial', 'skill_gap'];
//   team_has_skill: a matched skill is declared at Intermediate or Advanced level by at least one listed member
//   partial       : the team declares a related skill, or only Beginner level (matchedSkills is not empty)
//   skill_gap     : the team declares nothing relevant (matchedSkills is empty and learning time is needed)
export const DIFFICULTIES = ['low', 'medium', 'high'];
export const COMPATIBILITY_RATINGS = ['compatible', 'compatible_with_caveats', 'risky'];
export const COMPATIBILITY_STATUSES = ['works_well', 'works_with_setup', 'known_issues'];
export const CONSIDERATION_AREAS = ['setup', 'integration', 'data', 'security', 'performance', 'testing', 'deployment', 'other'];

const LEVEL_RANK = { Beginner: 1, Intermediate: 2, Advanced: 3 };
const round1 = (n) => Math.round(n * 10) / 10;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9+#]+/g, '');

// ---- input structure ----------------------------------------------------------------------------------------------
// Who really declared which skill. Computed by CODE from the team members (the model may only refer to it).
// Shape: [{ skill, holders: [{ memberId, level }] }], sorted by skill name so it is deterministic.
export function buildSkillInventory(members = []) {
  const bySkill = new Map();
  for (const m of members) {
    for (const s of m.skills || []) {
      const key = String(s.name).toLowerCase();
      if (!bySkill.has(key)) bySkill.set(key, { skill: s.name, holders: [] });
      const entry = bySkill.get(key);
      const have = entry.holders.find((h) => h.memberId === m.memberId);
      if (!have) entry.holders.push({ memberId: m.memberId, level: s.level });
      else if (LEVEL_RANK[s.level] > LEVEL_RANK[have.level]) have.level = s.level;
    }
  }
  return [...bySkill.values()].sort((a, b) => a.skill.localeCompare(b.skill));
}

// The planning facts the stack must respect, computed from the real team capacity and the validated scope.
export function planningConstraints(team, scope) {
  return {
    totalWeeks: team?.totalWeeks ?? null,
    weeklyCapacityHours: team?.weeklyCapacityHours ?? null,
    totalCapacityHours: team?.totalCapacityHours ?? null,
    capacityKnown: !!team?.capacityKnown,
    teamSize: Array.isArray(team?.members) ? team.members.length : 0,
    mvpHours: scope?.timeAllocation?.mvpHours ?? null,
    integrationTestingDocsHours: scope?.timeAllocation?.integrationTestingDocsHours ?? null,
  };
}

// snapshot = the stored context ({ academic, project, team }, i.e. Blueprint.inputSnapshot): real project, members by
// memberId with their declared skills, capacity. No name, USN, email or credentials.
// feasibility / scope = the stored, validated outputs of the previous two agents.
export const inputFromSnapshot = (snapshot, feasibility, scope) => ({
  ...snapshot,
  feasibility,
  scope,
  skillInventory: buildSkillInventory(snapshot?.team?.members),
  planningConstraints: planningConstraints(snapshot?.team, scope),
});
export function buildInput(student, project, feasibility, scope) {
  return inputFromSnapshot(buildProjectContext(student, project), feasibility, scope);
}

// ---- input schema -------------------------------------------------------------------------------------------------
export function checkInput(input) {
  const c = createCheck();
  const p = c.obj('project', input?.project);
  c.str('project.title', p.title, { max: 200 });
  c.str('project.description', p.description, { max: 5000 });
  c.str('project.problemStatement', p.problemStatement, { max: 5000 });
  c.enumOf('project.projectType', p.projectType, ['individual', 'team']);
  const t = c.obj('team', input?.team);
  c.list('team.members', t.members, (m, path) => c.str(`${path}.memberId`, m?.memberId, { max: 10 }), { min: 1, max: 12 });
  for (const k of ['weeklyCapacityHours', 'totalWeeks', 'totalCapacityHours']) if (!Number.isFinite(t[k])) c.err(`team.${k}`, 'must be a number');
  if (typeof t.capacityKnown !== 'boolean') c.err('team.capacityKnown', 'must be true or false');
  if (typeof t.skillsKnown !== 'boolean') c.err('team.skillsKnown', 'must be true or false');
  c.obj('academic', input?.academic);
  if (c.errors.length) return c.errors; // the upstream checks below need a sound context

  // Both upstream results must be genuinely VALID: re-validate them with the Feasibility and Scope agents' own rules.
  if (!isObj(input.feasibility)) c.err('feasibility', 'the validated feasibility result is required');
  else for (const e of validateFeasibility(input.feasibility, input).errors) c.errors.push(`feasibility.${e}`);

  if (!isObj(input.scope)) c.err('scope', 'the validated scope result is required');
  else if (input.scope.scopeStatus !== 'defined') {
    // Scope also returns "needs_clarification" / "not_defined" results. Without a defined scope there is nothing to choose technologies for.
    c.err('scope', `a defined scope is required (its scopeStatus is "${String(input.scope.scopeStatus).slice(0, 30)}"): technologies cannot be recommended for a project whose scope is not defined`);
  } else if (!c.errors.length) {
    for (const e of validateScope(input.scope, { ...input, timeBudget: timeBudget(input.team) }).errors) c.errors.push(`scope.${e}`);
  }
  if (c.errors.length) return c.errors;

  // The derived blocks must be the ones computed from this very team and scope (no hand-built or stale copies).
  if (JSON.stringify(input.skillInventory) !== JSON.stringify(buildSkillInventory(input.team.members)))
    c.err('skillInventory', 'must be computed from team.members (build the input with buildInput / inputFromSnapshot)');
  if (JSON.stringify(input.planningConstraints) !== JSON.stringify(planningConstraints(input.team, input.scope)))
    c.err('planningConstraints', 'must be computed from the team and the validated scope (build the input with buildInput / inputFromSnapshot)');
  return c.errors;
}

// ---- output schema + deterministic consistency checks -------------------------------------------------------------
export function validate(raw, input) {
  const c = createCheck();
  const r = c.obj('output', raw);
  const inventory = new Map((input?.skillInventory || []).map((e) => [e.skill.toLowerCase(), e]));
  const featureIds = [...(input?.scope?.mvpFeatures || []), ...(input?.scope?.stretchFeatures || [])].map((f) => f.id);

  // One recommended technology with the reasoning, skill fit and learning effort for THIS team.
  const choice = (path, x) => {
    const o = c.obj(path, x);
    const technology = c.str(`${path}.technology`, o.technology, { min: 2, max: 60 });
    const purpose = c.str(`${path}.purpose`, o.purpose, { min: 10, max: 250 });
    const reasons = c.strList(`${path}.reasons`, o.reasons, { min: 1, max: 4, itemMin: 15, itemMax: 300 });
    const skillFit = c.enumOf(`${path}.skillFit`, o.skillFit, SKILL_FITS);

    const matchedSkills = c.list(`${path}.matchedSkills`, o.matchedSkills, (m, p) => {
      const mo = c.obj(p, m);
      const name = c.str(`${p}.skill`, mo.skill, { min: 1, max: 60 });
      const entry = name ? inventory.get(name.toLowerCase()) : null;
      if (name && !entry) c.err(`${p}.skill`, 'is not one of the skills the team declared (see skillInventory); list only skills the team really declared');
      const ids = c.strList(`${p}.memberIds`, mo.memberIds, { min: 1, max: 12, itemMin: 1, itemMax: 10 });
      const holders = [];
      if (entry) {
        for (const id of ids) {
          const h = entry.holders.find((x) => x.memberId === id);
          if (!h) c.err(`${p}.memberIds`, `contains a member who did not declare "${entry.skill}" (declared by: ${entry.holders.map((x) => x.memberId).join(', ')})`);
          else if (!holders.some((x) => x.memberId === id)) holders.push({ memberId: id, level: h.level }); // level comes from the real profile, not the model
        }
      }
      return { skill: entry ? entry.skill : name, holders };
    }, { min: 0, max: 6 });

    const lo = c.obj(`${path}.learning`, o.learning);
    const learning = {
      difficulty: c.enumOf(`${path}.learning.difficulty`, lo.difficulty, DIFFICULTIES),
      estimatedHours: c.int(`${path}.learning.estimatedHours`, lo.estimatedHours, { min: 0, max: 120 }),
      note: c.str(`${path}.learning.note`, lo.note, { min: 10, max: 300 }),
    };

    if (skillFit && Array.isArray(o.matchedSkills)) {
      const strong = matchedSkills.some((m) => m.holders.some((h) => LEVEL_RANK[h.level] >= LEVEL_RANK.Intermediate));
      if (skillFit === 'team_has_skill' && !strong) c.err(`${path}.skillFit`, '"team_has_skill" requires matchedSkills in which at least one listed member declared the skill at Intermediate or Advanced level; otherwise use "partial" or "skill_gap"');
      if (skillFit === 'partial' && matchedSkills.length === 0) c.err(`${path}.skillFit`, '"partial" requires at least one matched skill (a related skill, or the skill at Beginner level, that the team really declared)');
      if (skillFit === 'skill_gap' && matchedSkills.length > 0) c.err(`${path}.skillFit`, '"skill_gap" means the team declared nothing relevant, so matchedSkills must be an empty array');
      if (skillFit === 'skill_gap' && learning.estimatedHours !== null && learning.estimatedHours < 1) c.err(`${path}.learning.estimatedHours`, 'a skill gap needs at least 1 hour of learning time');
    }
    return { technology, purpose, reasons, skillFit, matchedSkills, learning };
  };

  // One layer of the stack: primary choice, supporting tools and alternatives that were not chosen.
  const layer = (path, x) => {
    const o = c.obj(path, x);
    const primary = choice(`${path}.primary`, o.primary);
    const supportingTools = c.list(`${path}.supportingTools`, o.supportingTools, (t, p) => {
      const to = c.obj(p, t);
      return { name: c.str(`${p}.name`, to.name, { min: 2, max: 60 }), purpose: c.str(`${p}.purpose`, to.purpose, { min: 10, max: 200 }) };
    }, { min: 0, max: 5 });
    const alternatives = c.list(`${path}.alternatives`, o.alternatives, (a, p) => {
      const ao = c.obj(p, a);
      return {
        technology: c.str(`${p}.technology`, ao.technology, { min: 2, max: 60 }),
        whyNotChosen: c.str(`${p}.whyNotChosen`, ao.whyNotChosen, { min: 15, max: 300 }),
        preferWhen: c.str(`${p}.preferWhen`, ao.preferWhen, { min: 15, max: 300 }),
      };
    }, { min: 1, max: 3 });

    const distinct = (list, key, what) => {
      const seen = new Set([norm(primary.technology)]);
      for (const item of list) {
        const k = norm(item[key]);
        if (k && seen.has(k)) { c.err(`${path}.${what}`, 'must not repeat the primary technology or contain the same technology twice'); return; }
        seen.add(k);
      }
    };
    distinct(supportingTools, 'name', 'supportingTools');
    distinct(alternatives, 'technology', 'alternatives');
    return { primary, supportingTools, alternatives };
  };

  const summary = c.str('summary', r.summary, { min: 30, max: 800 });
  const frontend = layer('frontend', r.frontend);
  const backend = layer('backend', r.backend);
  const database = layer('database', r.database);
  const deployment = layer('deployment', r.deployment);

  // AI/ML only when relevant: the flag and the section must agree.
  const rel = c.obj('aiMlRelevance', r.aiMlRelevance);
  let relevant = null;
  if (typeof rel.relevant === 'boolean') relevant = rel.relevant; else c.err('aiMlRelevance.relevant', 'must be true or false');
  const relevanceReason = c.str('aiMlRelevance.reason', rel.reason, { min: 15, max: 400 });
  let aiMl = null;
  if (r.aiMl === null || r.aiMl === undefined) {
    if (relevant === true) c.err('aiMl', 'must be provided because aiMlRelevance.relevant is true');
  } else if (relevant === false) c.err('aiMl', 'must be null because aiMlRelevance.relevant is false');
  else aiMl = layer('aiMl', r.aiMl);

  // Every technology the stack actually recommends (primary or supporting), for the compatibility check.
  const layers = { frontend, backend, database, aiMl, deployment };
  const chosen = new Set();
  for (const l of Object.values(layers)) if (l) { chosen.add(norm(l.primary.technology)); l.supportingTools.forEach((t) => chosen.add(norm(t.name))); }

  const co = c.obj('compatibility', r.compatibility);
  const overall = c.enumOf('compatibility.overall', co.overall, COMPATIBILITY_RATINGS);
  const compatSummary = c.str('compatibility.summary', co.summary, { min: 20, max: 500 });
  const checks = c.list('compatibility.checks', co.checks, (x, p) => {
    const o = c.obj(p, x);
    const technologies = c.strList(`${p}.technologies`, o.technologies, { min: 2, max: 2, itemMin: 2, itemMax: 60 });
    if (technologies.length === 2) {
      if (norm(technologies[0]) === norm(technologies[1])) c.err(`${p}.technologies`, 'must name two different technologies');
      if (technologies.some((t) => !chosen.has(norm(t)))) c.err(`${p}.technologies`, 'both technologies must be ones recommended in this stack (a primary or supporting technology), written as named there');
    }
    return { technologies, status: c.enumOf(`${p}.status`, o.status, COMPATIBILITY_STATUSES), note: c.str(`${p}.note`, o.note, { min: 15, max: 300 }) };
  }, { min: 1, max: 8 });
  if (overall === 'compatible' && checks.some((k) => k.status === 'known_issues')) c.err('compatibility.overall', '"compatible" cannot be used when a check reports known_issues');
  if (overall === 'risky' && checks.length && !checks.some((k) => k.status === 'known_issues')) c.err('compatibility.overall', '"risky" requires at least one check with status known_issues');

  const implementationConsiderations = c.list('implementationConsiderations', r.implementationConsiderations, (x, p) => {
    const o = c.obj(p, x);
    const relatedFeatureIds = c.strList(`${p}.relatedFeatureIds`, o.relatedFeatureIds, { min: 0, max: 4, itemMin: 2, itemMax: 5 });
    if (relatedFeatureIds.some((id) => !featureIds.includes(id))) c.err(`${p}.relatedFeatureIds`, `may only contain feature ids from the scope (${featureIds.join(', ')})`);
    return { area: c.enumOf(`${p}.area`, o.area, CONSIDERATION_AREAS), consideration: c.str(`${p}.consideration`, o.consideration, { min: 20, max: 400 }), relatedFeatureIds };
  }, { min: 2, max: 8 });

  // Stage 3.3B: rules about whether the recommendation is realistic for this scope and team.
  checkRecommendation(c, input, { summary, layers, relevant, relevanceReason, compatSummary, checks, implementationConsiderations });

  if (c.errors.length) return { value: null, errors: c.errors };

  // ---- derived by CODE after validation, so these numbers can never contradict the team's real profile ----
  const primaries = LAYERS.filter((l) => layers[l]).map((l) => ({ layer: l, ...layers[l].primary }));
  const used = new Map();
  for (const p of primaries) {
    for (const m of p.matchedSkills) {
      if (!used.has(m.skill)) used.set(m.skill, { skill: m.skill, holders: m.holders, usedFor: [] });
      if (!used.get(m.skill).usedFor.includes(p.technology)) used.get(m.skill).usedFor.push(p.technology);
    }
  }
  const totalHours = primaries.reduce((s, p) => s + p.learning.estimatedHours, 0);
  const capacity = input?.planningConstraints;
  const hardest = primaries.reduce((m, p) => (DIFFICULTIES.indexOf(p.learning.difficulty) > m ? DIFFICULTIES.indexOf(p.learning.difficulty) : m), 0);

  return {
    value: {
      stackStatus: 'recommended', // set by code, like Scope's scopeStatus: a model-supplied status is never read
      aiGenerated: true,
      basedOn: input?.feasibility && input?.scope
        ? { feasibilityVerdict: input.feasibility.verdict, feasibilityScore: input.feasibility.feasibilityScore, scopeStatus: input.scope.scopeStatus, mvpFeatureCount: (input.scope.mvpFeatures || []).length }
        : null,
      summary,
      frontend, backend, database, aiMl, deployment,
      aiMlRelevance: { relevant, reason: relevanceReason },
      compatibility: { overall, summary: compatSummary, checks },
      implementationConsiderations,
      skillSummary: {
        existingSkillsUsed: [...used.values()],
        skillGaps: primaries.filter((p) => p.skillFit !== 'team_has_skill').map((p) => ({ layer: p.layer, technology: p.technology, skillFit: p.skillFit, difficulty: p.learning.difficulty, estimatedHours: p.learning.estimatedHours })),
        totalEstimatedLearningHours: totalHours,
        learningShareOfCapacityPercent: capacity?.capacityKnown && capacity.totalCapacityHours > 0 ? round1((totalHours / capacity.totalCapacityHours) * 100) : null,
        overallLearningDifficulty: DIFFICULTIES[hardest], // the highest difficulty among the five primary technologies
        computedBySystem: true,
      },
    },
    errors: [],
  };
}

// ======================================================================================================================
// STAGE 3.3B: deterministic recommendation rules. They only ADD errors; they never change a recommendation.
// ======================================================================================================================
export const LEARNING_LIMITS = {
  hoursByDifficulty: { low: [0, 15], medium: [2, 40], high: [10, 120] },
  maxHoursWhenTeamHasSkill: 15,
  maxShareOfCapacity: 0.3, // learning hours of all primary technologies together
  minAllowanceHours: 10,   // floor for very small projects: five layers of 2 hours
};
export const COMPLEXITY_LIMITS = { maxHardNewTechnologies: 1, maxSupportingTools: 12 };
export const learningAllowanceHours = (totalCapacityHours) =>
  Math.max(Math.floor(totalCapacityHours * LEARNING_LIMITS.maxShareOfCapacity), LEARNING_LIMITS.minAllowanceHours);

// Version numbers and bracketed notes are ignored, and common spellings are unified ("React.js 18" -> "react").
const ALIASES = {
  reactjs: 'react', node: 'nodejs', expressjs: 'express', vuejs: 'vue', angularjs: 'angular', postgres: 'postgresql', mongo: 'mongodb',
  mongodbatlas: 'mongodb', k8s: 'kubernetes', apachekafka: 'kafka', apachespark: 'spark', apachehadoop: 'hadoop', apachecassandra: 'cassandra',
  sklearn: 'scikitlearn', tailwind: 'tailwindcss', next: 'nextjs', rubyonrails: 'rails', aspnet: 'aspnetcore', html5: 'html', css3: 'css',
};
const techKey = (name) => {
  const k = norm(String(name || '').replace(/\([^)]*\)/g, ' ').trim().replace(/\s+v?\d+(\.(\d+|x))*$/i, ''));
  return Object.hasOwn(ALIASES, k) ? ALIASES[k] : k;
};

// Well-known technologies only. layers: where it may be the PRIMARY choice. direct: other declared skills that count as having
// it. related: declared skills that only justify "partial".
const tech = (layers, direct = [], related = []) => ({ layers: layers.split(' '), direct, related });
const CATALOG = {
  html: tech('frontend', ['htmlcss']), css: tech('frontend', ['htmlcss']), htmlcss: tech('frontend', ['html', 'css']),
  javascript: tech('frontend backend', [], ['typescript']), typescript: tech('frontend backend', [], ['javascript']),
  react: tech('frontend', ['nextjs'], ['javascript', 'typescript', 'reactnative']), vue: tech('frontend', [], ['javascript', 'typescript']),
  angular: tech('frontend', [], ['typescript', 'javascript']), svelte: tech('frontend', [], ['javascript', 'typescript']),
  tailwindcss: tech('frontend', [], ['css', 'htmlcss']), nextjs: tech('frontend backend', [], ['react', 'javascript', 'typescript']),
  flutter: tech('frontend', [], ['dart']), reactnative: tech('frontend', [], ['react', 'javascript', 'typescript']),
  nodejs: tech('backend', ['express', 'nestjs'], ['javascript', 'typescript']), express: tech('backend', ['nodejs'], ['javascript', 'typescript']),
  nestjs: tech('backend', [], ['nodejs', 'express', 'typescript', 'javascript']),
  python: tech('backend aiMl', [], ['django', 'flask', 'fastapi', 'pandas']), java: tech('backend frontend', [], ['springboot', 'spring']), php: tech('backend frontend', [], ['laravel']),
  django: tech('backend frontend', [], ['python']), flask: tech('backend frontend', [], ['python']), fastapi: tech('backend', [], ['python']),
  springboot: tech('backend', [], ['java', 'spring']), laravel: tech('backend frontend', [], ['php']), rails: tech('backend frontend', [], ['ruby']),
  aspnetcore: tech('backend frontend', [], ['c#', 'csharp']),
  mongodb: tech('database', ['mongoose'], ['nosql']), mysql: tech('database', ['sql'], ['postgresql', 'sqlite', 'mariadb']),
  postgresql: tech('database', ['sql'], ['mysql', 'sqlite', 'mariadb']), sqlite: tech('database', ['sql'], ['mysql', 'postgresql', 'mariadb']),
  mariadb: tech('database', ['sql', 'mysql'], ['postgresql', 'sqlite']), firestore: tech('database', ['firebase']),
  redis: tech('database backend'), firebase: tech('backend database deployment'), supabase: tech('backend database'),
  tensorflow: tech('aiMl', [], ['python', 'keras', 'machinelearning']), pytorch: tech('aiMl', [], ['python', 'machinelearning']),
  keras: tech('aiMl', [], ['python', 'tensorflow', 'machinelearning']), scikitlearn: tech('aiMl', [], ['python', 'machinelearning', 'pandas']),
  opencv: tech('aiMl', [], ['python', 'computervision']),
  render: tech('deployment'), railway: tech('deployment'), heroku: tech('deployment'), netlify: tech('deployment'),
  vercel: tech('deployment'), githubpages: tech('deployment'),
};
const known = (key) => (Object.hasOwn(CATALOG, key) ? CATALOG[key] : null);

const GENERIC_NAMES = new Set(['database', 'db', 'nosql', 'nosqldatabase', 'relationaldatabase', 'sqldatabase', 'framework', 'webframework', 'frontendframework', 'backendframework', 'library', 'cloud', 'cloudplatform', 'cloudhosting', 'cloudservice', 'hosting', 'webhosting', 'server', 'webserver', 'backend', 'frontend', 'api', 'restapi', 'ai', 'ml', 'aiml', 'aimodel', 'mlmodel', 'machinelearning', 'model', 'programminglanguage', 'tbd', 'na', 'none', 'other', 'any']);
const VAGUE_NAME = /^(a|an|any|some)\s|\b(or|etc)\b|and\/or|\b(modern|suitable|appropriate|popular)\b/i;

const ONE_OF = [
  { what: 'frontend framework', layers: ['frontend', 'backend'], members: ['react', 'vue', 'angular', 'svelte'] },
  { what: 'backend framework', layers: ['frontend', 'backend'], members: ['express', 'django', 'flask', 'fastapi', 'springboot', 'laravel', 'rails', 'aspnetcore'] }, // a separate AI service in aiMl is allowed
  { what: 'main database', layers: ['database'], members: ['mongodb', 'mysql', 'postgresql', 'sqlite', 'mariadb', 'firestore'] },
];
// A companion tool is unusable without the technology it belongs to.
const NEEDS = {
  mongoose: ['mongodb'], pymongo: ['mongodb'], sequelize: ['mysql', 'postgresql', 'sqlite', 'mariadb'], reactrouter: ['react', 'nextjs'],
  vuerouter: ['vue', 'nuxt'], djangorestframework: ['django'], flasksqlalchemy: ['flask'], expo: ['reactnative'],
};
const SERVER_BACKENDS = ['nodejs', 'express', 'nestjs', 'django', 'flask', 'fastapi', 'springboot', 'laravel', 'rails', 'php', 'aspnetcore'];
const SERVER_HOSTS = ['render', 'railway', 'heroku', 'vercel', 'flyio', 'aws', 'awsec2', 'azure', 'googlecloudrun', 'pythonanywhere', 'digitalocean'];
const HEAVY = ['kubernetes', 'kafka', 'hadoop', 'spark', 'cassandra', 'terraform', 'istio', 'microservices', 'elasticsearch'];
const ML_ONLY = ['tensorflow', 'keras', 'pytorch', 'scikitlearn', 'huggingface', 'huggingfacetransformers', 'transformers', 'openaiapi', 'geminiapi', 'langchain', 'yolo', 'spacy'];
const AI_EVIDENCE = /\b(ai\b|ml\b|machine[- ]learning|model|predict|classif|detect|recogni[sz]|recommend|sentiment|nlp|vision|neural|chatbot|translat|summari[sz]|forecast|cluster|face|speech|image)/i;
// Technology that only makes sense if the project actually asks for that kind of feature.
const CATEGORIES = [
  { what: 'mobile app', members: ['flutter', 'reactnative', 'swift', 'swiftui', 'ionic', 'expo', 'android', 'androidstudio', 'ios'], evidence: /\b(mobile|android|ios|smartphones?|phone app)\b/i },
  { what: 'blockchain', members: ['solidity', 'ethereum', 'hardhat', 'ganache', 'web3js', 'etherspy', 'hyperledger', 'hyperledgerfabric'], evidence: /\b(blockchain|smart contracts?|ethereum|web3|ledger)\b/i },
  { what: 'payment', members: ['stripe', 'razorpay', 'paypal', 'paytm'], evidence: /\b(payments?|checkout|billing|pay|donations?|fees?)\b/i },
];
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const sentences = (s) => String(s || '').split(/(?<=[.!?;])\s+/);

function checkRecommendation(c, input, r) {
  const inventory = input?.skillInventory || [];
  const scope = input?.scope || {};
  const project = input?.project || {};
  const features = [...(scope.mvpFeatures || []), ...(scope.stretchFeatures || [])];
  const featureText = features.map((f) => `${f.name} ${f.description} ${f.rationale || ''}`).join(' ');
  const present = LAYERS.filter((l) => r.layers[l]);

  // every recommended technology (primary + supporting tools), with where it is used
  const used = present.flatMap((l) => [
    { layer: l, path: `${l}.primary.technology`, name: r.layers[l].primary.technology },
    ...r.layers[l].supportingTools.map((t, i) => ({ layer: l, path: `${l}.supportingTools[${i}].name`, name: t.name })),
  ]).map((u) => ({ ...u, key: techKey(u.name) }));
  const keys = new Set(used.map((u) => u.key));

  // 1. a recommendation names one real technology, not a category or a choice
  const named = [...used, ...present.flatMap((l) => r.layers[l].alternatives.map((a, i) => ({ path: `${l}.alternatives[${i}].technology`, name: a.technology, key: techKey(a.technology) })))];
  for (const u of named) if (u.name && (GENERIC_NAMES.has(u.key) || VAGUE_NAME.test(u.name))) c.err(u.path, 'is too generic: name exactly one specific technology');

  // 2. skill fit and its explanation must match the declared skills
  let hardNew = 0;
  let learningHours = 0;
  for (const l of present) {
    const p = r.layers[l].primary;
    const path = `${l}.primary`;
    const key = techKey(p.technology);
    const info = known(key);
    if (info && !info.layers.includes(l)) c.err(`${path}.technology`, `${key} cannot be the primary ${l} technology (it belongs to: ${info.layers.join(', ')})`);

    const declared = inventory.find((e) => techKey(e.skill) === key);
    const declaredStrong = !!declared?.holders.some((h) => LEVEL_RANK[h.level] >= LEVEL_RANK.Intermediate);
    if (declared && p.skillFit === 'skill_gap') c.err(`${path}.skillFit`, `the team declared "${declared.skill}", so this is not a skill gap: list it in matchedSkills`);
    else if (declaredStrong && p.skillFit === 'partial') c.err(`${path}.skillFit`, `the team declared "${declared.skill}" at Intermediate or Advanced level, so use "team_has_skill"`);
    if (info && p.matchedSkills.length) {
      const direct = [key, ...info.direct];
      const strongDirect = p.matchedSkills.some((m) => direct.includes(techKey(m.skill)) && m.holders.some((h) => LEVEL_RANK[h.level] >= LEVEL_RANK.Intermediate));
      if (p.skillFit === 'team_has_skill' && !strongDirect) c.err(`${path}.skillFit`, `"team_has_skill" needs a matched skill that covers ${key} itself at Intermediate or Advanced level; a different or related skill is only "partial"`);
      if (p.skillFit === 'partial' && !p.matchedSkills.some((m) => [...direct, ...info.related].includes(techKey(m.skill)))) c.err(`${path}.matchedSkills`, `none of the matched skills is related to ${key}; if the team has nothing relevant use "skill_gap"`);
    }

    // Narrow wording check: only clear statements about THIS technology are judged.
    if (p.technology) {
      const t = `${escapeRe(p.technology)}(?![a-z0-9])`;
      const claims = new RegExp(`\\b(already (knows?|uses?)|(is|are) (already )?(familiar with|experienced (in|with)|proficient (in|with))|(has|have) (prior )?experience (in|with)) ${t}`, 'i');
      const denies = new RegExp(`\\b(the team (is new to|is unfamiliar with|has never used|has no (prior )?experience (in|with)|does not know)|nobody (knows|has used)|no (team )?member (knows|has used)) ${t}`, 'i');
      for (const s of [...p.reasons, p.learning.note].flatMap(sentences)) {
        if (p.skillFit === 'skill_gap' && claims.test(s) && !/\b(no|not|none|nobody|neither|never|without)\b|n't/i.test(s)) c.err(`${path}.reasons`, 'the explanation (reasons or learning note) claims experience with this technology, but skillFit is "skill_gap"');
        if (p.skillFit === 'team_has_skill' && denies.test(s)) c.err(`${path}.reasons`, 'the explanation (reasons or learning note) says the team lacks this technology, but skillFit is "team_has_skill"');
      }
    }

    // 3. learning effort
    const { difficulty, estimatedHours: h } = p.learning;
    if (Number.isInteger(h)) {
      learningHours += h;
      if (difficulty) {
        const [min, max] = LEARNING_LIMITS.hoursByDifficulty[difficulty];
        if (h < min || h > max) c.err(`${path}.learning.estimatedHours`, `${difficulty} difficulty needs between ${min} and ${max} hours`);
      }
      if (h === 0 && p.skillFit && p.skillFit !== 'team_has_skill') c.err(`${path}.learning.estimatedHours`, '0 hours is only possible when the team already has the skill');
      if (p.skillFit === 'team_has_skill' && h > LEARNING_LIMITS.maxHoursWhenTeamHasSkill) c.err(`${path}.learning.estimatedHours`, `a skill the team already has needs at most ${LEARNING_LIMITS.maxHoursWhenTeamHasSkill} hours`);
    }
    if (p.skillFit === 'team_has_skill' && difficulty === 'high') c.err(`${path}.learning.difficulty`, 'cannot be "high" for a skill the team already has');
    if (p.skillFit === 'skill_gap' && difficulty === 'high') hardNew += 1;
  }
  const capacity = input?.planningConstraints;
  if (capacity?.capacityKnown && capacity.totalCapacityHours > 0) {
    const allowed = learningAllowanceHours(capacity.totalCapacityHours);
    if (learningHours > allowed) c.err('learning', `the primary technologies need ${learningHours} learning hours, but at most ${allowed} are realistic with ${capacity.totalCapacityHours} h of team time: prefer technologies the team knows or simpler ones`);
  }

  // 4. unnecessary complexity
  if (hardNew > COMPLEXITY_LIMITS.maxHardNewTechnologies) c.err('learning', `${hardNew} primary technologies are both new to the team and of high difficulty; at most ${COMPLEXITY_LIMITS.maxHardNewTechnologies} is allowed`);
  const toolCount = present.reduce((n, l) => n + r.layers[l].supportingTools.length, 0);
  if (toolCount > COMPLEXITY_LIMITS.maxSupportingTools) c.err('supportingTools', `the stack lists ${toolCount} supporting tools; keep at most ${COMPLEXITY_LIMITS.maxSupportingTools} across all layers`);
  const requested = new Set([...inventory.map((e) => techKey(e.skill)), ...(project.preferredTechnologies || []).map(techKey)]);
  for (const u of used) {
    if (HEAVY.includes(u.key) && !requested.has(u.key) && !norm(featureText).includes(u.key)) c.err(u.path, `${u.key} is unnecessary complexity for a student team: neither the team, the preferences nor the scope asks for it`);
  }
  for (const rule of ONE_OF) {
    const found = [...new Set(used.filter((u) => rule.layers.includes(u.layer) && rule.members.includes(u.key)).map((u) => u.key))];
    if (found.length > 1) c.err('compatibility', `use one ${rule.what}, not several (${found.join(', ')})`);
  }

  // 5. technologies must work together
  for (const u of used) {
    if (Object.hasOwn(NEEDS, u.key) && !NEEDS[u.key].some((k) => keys.has(k))) c.err(u.path, `${u.key} is incompatible with this stack: it only works with ${NEEDS[u.key].join(' or ')}`);
  }
  if (techKey(r.layers.deployment?.primary.technology) === 'githubpages' && present.includes('backend')
    && SERVER_BACKENDS.includes(techKey(r.layers.backend.primary.technology)) && !r.layers.deployment.supportingTools.some((t) => SERVER_HOSTS.includes(techKey(t.name))))
    c.err('deployment.primary.technology', 'GitHub Pages only serves static files and cannot run this backend: choose a host that can, or add one as a supporting tool');

  // 6. technologies must fit the scope
  const outText = (scope.outOfScope || []).map((x) => x.item).join(' ');
  const projectText = [project.title, project.description, project.problemStatement, project.expectedOutcomes, ...(project.preferredTechnologies || [])].join(' ');
  for (const cat of CATEGORIES) {
    const wanted = cat.evidence.test(featureText) || (!cat.evidence.test(outText) && (cat.evidence.test(projectText) || cat.members.some((m) => requested.has(m))));
    if (wanted) continue;
    for (const u of used) if (cat.members.includes(u.key)) c.err(u.path, `is ${cat.what} technology, but the defined scope has no ${cat.what} feature`);
  }
  if (r.relevant === false) {
    for (const u of used) if (ML_ONLY.includes(u.key)) c.err(u.path, 'is an AI/ML technology, but aiMlRelevance.relevant is false');
  } else if (r.relevant === true) {
    const title = String(project.title || '');
    const withoutTitle = title ? featureText.replace(new RegExp(escapeRe(title), 'gi'), ' ') : featureText; // a title is not evidence
    if (!AI_EVIDENCE.test(withoutTitle)) c.err('aiMlRelevance.relevant', 'no scope feature describes an AI/ML task, so it must be false and aiMl must be null');
  }

  // 7. feature references
  const ids = new Set(features.map((f) => f.id));
  const mvpIds = new Set((scope.mvpFeatures || []).map((f) => f.id));
  r.implementationConsiderations.forEach((x, i) => {
    if (new Set(x.relatedFeatureIds).size !== x.relatedFeatureIds.length) c.err(`implementationConsiderations[${i}].relatedFeatureIds`, 'must not repeat a feature id');
  });
  if (mvpIds.size && r.implementationConsiderations.length && !r.implementationConsiderations.some((x) => x.relatedFeatureIds.some((id) => mvpIds.has(id))))
    c.err('implementationConsiderations', `at least one consideration must refer to an MVP feature (${[...mvpIds].join(', ')})`);
  const texts = [
    ['summary', r.summary], ['aiMlRelevance.reason', r.relevanceReason], ['compatibility.summary', r.compatSummary],
    ...r.checks.map((x, i) => [`compatibility.checks[${i}].note`, x.note]),
    ...r.implementationConsiderations.map((x, i) => [`implementationConsiderations[${i}].consideration`, x.consideration]),
    ...present.flatMap((l) => { const { primary: p, supportingTools, alternatives } = r.layers[l]; return [
      [`${l}.primary`, [p.purpose, ...p.reasons, p.learning.note].join(' ')],
      [`${l}.supportingTools`, supportingTools.map((t) => t.purpose).join(' ')],
      [`${l}.alternatives`, alternatives.map((a) => `${a.whyNotChosen} ${a.preferWhen}`).join(' ')],
    ]; }),
  ];
  if (ids.size) {
    for (const [path, text] of texts) {
      const mentioned = [...String(text || '').matchAll(/\b[Ff]eatures?\s+([MS]\d{1,2}(?:\s*(?:,|and|&|\/)\s*[MS]\d{1,2})*)/g)].flatMap((m) => m[1].match(/[MS]\d{1,2}/g));
      if (mentioned.some((id) => !ids.has(id))) c.err(path, `mentions a feature id that is not in the scope (valid: ${[...ids].join(', ')})`);
    }
  }
}

// ======================================================================================================================
// STAGE 3.2: prompt, scope gate and run(). Same pattern as the Scope agent (agents/scopeAgent.js).
// ======================================================================================================================
export const buildPrompt = (input) => ({ system: SYSTEM, user: buildUser(input) });

// What the Tech Stack agent does for each scope result (the Scope agent's "scopeStatus"):
// recommend : call the LLM and recommend a stack (scope is "defined")
// gate      : do NOT recommend technologies - there is no defined scope to choose them for (needs_clarification, not_defined)
export function stackMode(input) {
  const status = input.scope.scopeStatus;
  return status === 'defined' ? { mode: 'recommend' } : { mode: 'gate', cause: status };
}

const SECTIONS = ['summary', 'frontend', 'backend', 'database', 'aiMl', 'deployment', 'aiMlRelevance', 'compatibility', 'implementationConsiderations', 'skillSummary'];
const sectionsNull = () => Object.fromEntries(SECTIONS.map((k) => [k, null]));

// Deterministic result for the "do not recommend a stack" cases. Built by code from the verified Scope result.
// No LLM is called, so nothing here can be an invented technology.
export function gateOutput(input, { cause }) {
  const f = input.feasibility;
  const s = input.scope;
  const out = {
    stackStatus: 'not_recommended', aiGenerated: false,
    basedOn: { feasibilityVerdict: f.verdict, feasibilityScore: f.feasibilityScore, scopeStatus: s.scopeStatus, mvpFeatureCount: Array.isArray(s.mvpFeatures) ? s.mvpFeatures.length : 0 },
    explanation: '', clarifyingQuestions: [], suggestedDirection: null, blockingConcerns: [], ...sectionsNull(),
  };
  if (cause === 'not_defined') {
    out.explanation = `No technologies were recommended because no scope was defined: the feasibility analysis concluded that this project is not feasible as described, and a stack chosen now would be for work the team cannot finish. Change the project idea or its limits and run the analysis again. Feasibility summary: ${f.summary}`;
    out.suggestedDirection = s.suggestedDirection ?? null; // carried over from the Scope result (which quoted feasibility); it is NOT a defined scope
    out.blockingConcerns = (s.blockingConcerns || []).map((x) => ({ area: x.area, description: x.description }));
    return out;
  }
  out.explanation = 'No technologies were recommended because the project scope is not defined yet (it needs clarification), and a stack chosen now would be a guess about what is being built. Answer the questions below, update the project, and run the analysis again.';
  out.clarifyingQuestions = [...(s.clarifyingQuestions || [])];
  return out;
}

// ---- run-time input check ---------------------------------------------------------------------------------------
// checkInput (Stage 3.1) is unchanged and still requires a DEFINED scope. run() needs one more decision: a Scope result that is
// legitimately "needs_clarification" / "not_defined" is not an input error, it is the gate case. So run() uses this check:
// - scope "defined"           -> the strict Stage 3.1 check, plus: the Scope agent must really have been able to define it
// - scope gated (2 statuses)  -> everything else must be valid, and the scope must be EXACTLY what the Scope agent produces
//                                 for this feasibility result and team, otherwise it is forged or stale and is rejected
// - anything else             -> rejected by the Stage 3.1 check
const GATED_SCOPE_STATUSES = ['needs_clarification', 'not_defined'];
const DEFINED_SCOPE_REQUIRED = 'scope: a defined scope is required'; // the Stage 3.1 message for a scope that is not defined
const STALE_SCOPE = 'scope: is not the result the Scope agent produces for this project and team (forged or stale); run the Scope agent again';
const canon = (v) => JSON.stringify(v, (k, x) => (isObj(x) ? Object.fromEntries(Object.keys(x).sort().map((key) => [key, x[key]])) : x));

function expectedScopeGate(input) {
  try {
    const scopeInput = { ...input, timeBudget: timeBudget(input.team) };
    const decision = scopeMode(scopeInput);
    return decision.mode === 'define' ? null : scopeGateOutput(scopeInput, decision);
  } catch { return null; }
}

function checkRunInput(input) {
  const errors = checkInput(input);
  const gated = isObj(input?.scope) && GATED_SCOPE_STATUSES.includes(input.scope.scopeStatus);
  if (!gated) {
    if (!errors.length && scopeMode({ ...input, timeBudget: timeBudget(input.team) }).mode !== 'define') errors.push(STALE_SCOPE);
    return errors;
  }
  const rest = errors.filter((e) => !e.startsWith(DEFINED_SCOPE_REQUIRED));
  if (rest.length) return rest;
  if (canon(input.skillInventory) !== canon(buildSkillInventory(input.team.members))) rest.push('skillInventory: must be computed from team.members (build the input with buildInput / inputFromSnapshot)');
  if (canon(input.planningConstraints) !== canon(planningConstraints(input.team, input.scope))) rest.push('planningConstraints: must be computed from the team and the validated scope (build the input with buildInput / inputFromSnapshot)');
  const expected = expectedScopeGate(input);
  if (!expected || canon(expected) !== canon(input.scope)) rest.push(STALE_SCOPE);
  return rest;
}

/**
 * Runs the agent. Input comes from buildInput(student, project, feasibilityOutput, scopeOutput).
 * Resolves with { agent, output, model, provider, attempts, invalidOutputs, gated }.
 * - gated:false -> the LLM recommended the stack (provider call through agentRunner, validated, with corrective retries)
 * - gated:true  -> the scope is not defined (needs_clarification / not_defined): code returns stackStatus "not_recommended", no LLM call
 */
export async function run(input, opts = {}) {
  const errors = checkRunInput(input);
  if (errors.length) throw new AgentInputError(NAME, errors);
  const decision = stackMode(input);
  if (decision.mode !== 'recommend') {
    return { agent: KEY, output: gateOutput(input, decision), model: null, provider: null, attempts: 0, invalidOutputs: 0, gated: true };
  }
  const result = await runAgent({ KEY, NAME, buildPrompt, validate, checkInput: checkRunInput }, input, opts);
  return { ...result, gated: false };
}
