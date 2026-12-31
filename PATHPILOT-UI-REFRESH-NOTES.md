# PathPilot UI refresh – 28 Dec 2026

This update is a frontend presentation and wording refresh. The existing backend routes, authentication, database operations, AI agents, prompts, generated data contracts, and project workflows were not intentionally changed.

## Project workspace
- Removed the per-project AI usage / token panel labelled “Assistant activity”.
- Removed the milestone list from the project overview screen (the existing backend milestone data remains available to progress, check-in, plan-adjustment, and faculty workflows).
- Reframed the project brief as “The thinking behind your project”, with sections for feasibility/readiness, problem definition, technical approach, and constraints to plan for.
- Replaced the prior action-card wording and hierarchy with a dedicated Work Areas hub: Weekly Check-in, Progress Overview, Document Studio, Risk Review, Plan Revision, and Path Companion.
- The Path Companion card is visually emphasized as the final destination in the hub.

## Dashboard
- Added a compact AI Resource Meter to the dashboard. It aggregates token/request usage from the existing per-project `/projects/<id>/ai-usage` endpoint. No token generation logic or backend endpoint was added.
- Rewrote the welcome, empty-project, and profile guidance copy.

## Other wording
- Replaced visible Project Mentor wording with Path Companion in the relevant frontend screens.
- Updated the new-project introduction and supporting text.

## Theme
The existing black sidebar, espresso-brown accent/header, cool-white canvas, and white card palette are retained.

## Verification
Archive integrity was checked after packaging. A frontend production build and browser end-to-end test were not run in this environment; please run `npm run build` from `iiproj/frontend` before presenting.
