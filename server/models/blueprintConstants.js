// Shared Blueprint enums kept separate from Mongoose so agents and pure tests can import them safely.
export const BLUEPRINT_STATUS = ['pending', 'processing', 'completed', 'failed', 'needs_input'];
export const BLUEPRINT_AGENTS = ['feasibility', 'scope', 'techStack', 'timeline'];
export const STEP_STATUS = ['pending', 'processing', 'completed', 'failed', 'skipped'];
