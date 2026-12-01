// Thin fetch wrapper. Auth is an httpOnly cookie, so no token is ever readable by JS.
export class ApiError extends Error {
  constructor(message, status, fieldErrors = {}) {
    super(message);
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

async function request(path, { method = 'GET', body, signal } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'include',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch {
    throw new ApiError('Cannot reach the server. Check that the API is running.', 0);
  }
  const data = await res.json().catch(() => ({}));
  // A 401 outside the auth endpoints means the session expired: tell the app so it can return to Login.
  if (res.status === 401 && !path.startsWith('/auth/')) window.dispatchEvent(new Event('pp:unauthorized'));
  if (!res.ok) throw new ApiError(data.message || 'Request failed.', res.status, data.errors);
  return data;
}

export const authApi = {
  register: (payload) => request('/auth/register', { method: 'POST', body: payload }),
  login: (payload) => request('/auth/login', { method: 'POST', body: payload }),
  facultyLogin: (payload) => request('/auth/faculty/login', { method: 'POST', body: payload }),
  logout: () => request('/auth/logout', { method: 'POST' }),
  me: () => request('/auth/me'),
};

export const profileApi = {
  get: () => request('/profile'),
  updateAcademic: (payload) => request('/profile', { method: 'PUT', body: payload }),
  updateSkills: (payload) => request('/profile/skills', { method: 'PUT', body: payload }),
};

export const projectApi = {
  list: () => request('/projects'),
  get: (id) => request(`/projects/${id}`),
  create: (payload) => request('/projects', { method: 'POST', body: payload }),
  update: (id, payload) => request(`/projects/${id}`, { method: 'PUT', body: payload }),
  remove: (id) => request(`/projects/${id}`, { method: 'DELETE' }),
  updatePlanning: (id, payload) => request(`/projects/${id}/planning`, { method: 'PUT', body: payload }),
};

export const blueprintApi = {
  run: (projectId) => request(`/projects/${projectId}/blueprints/run`, { method: 'POST' }),
  latest: (projectId, options = {}) => request(`/projects/${projectId}/blueprints/latest`, options),
  get: (projectId, blueprintId) => request(`/projects/${projectId}/blueprints/${blueprintId}`),
};

export const agentApi = {
  status: () => request('/agents/status'),
  run: (projectId) => request('/agents/project-intake/run', { method: 'POST', body: { projectId } }),
  list: ({ projectId, limit } = {}) => {
    const q = new URLSearchParams();
    if (projectId) q.set('projectId', projectId);
    if (limit) q.set('limit', limit);
    return request(`/agents/executions${q.toString() ? `?${q}` : ''}`);
  },
  get: (id) => request(`/agents/executions/${id}`),
};

export const dashboardApi = { summary: () => request('/dashboard') };

export const assessmentApi = {
  skills: () => request('/assessments/skills'),
  questions: (skill) => request(`/assessments/skills/${encodeURIComponent(skill)}`),
  submit: (skill, answers) => request(`/assessments/skills/${encodeURIComponent(skill)}/submit`, { method: 'POST', body: { answers } }),
  history: () => request('/assessments'),
  get: (id) => request(`/assessments/${id}`),
};

const qs = (params) => {
  const q = new URLSearchParams();
  Object.entries(params || {}).forEach(([k, v]) => { if (v !== '' && v != null) q.set(k, v); });
  return q.toString() ? `?${q}` : '';
};
export const facultyApi = {
  overview: () => request('/faculty/overview'),
  students: (params) => request(`/faculty/students${qs(params)}`),
  student: (id) => request(`/faculty/students/${id}`),
  projects: (params) => request(`/faculty/projects${qs(params)}`),
};
