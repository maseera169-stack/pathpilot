# PathPilot account workflow update

## Faculty access
- Registering from the Faculty workspace creates a normal account with a `PENDING` faculty access request.
- The registration screen displays a clear submitted/requested confirmation.
- Signing in from the Faculty workspace before approval returns a clear pending/rejected message instead of a generic role mismatch.
- Admin > User Management > Faculty Requests is the approval queue. Approval changes the user's role to `faculty`; rejection leaves the account as a student.
- After approval, the same email/password can be used from the Faculty workspace.

## Student account/profile
- Student registration no longer requires skills or areas of interest.
- Skills and interests are removed from the student profile editor and the dashboard profile-completion prompt.
- Existing project and AI workflows are retained. Legacy profile fields are kept compatible in storage but are not required or displayed in the account/profile UI.

## Verification notes
- Backend Python files pass `compileall` syntax compilation.
- ZIP archive integrity is checked after packaging.
- A complete Vite production build was not run in this environment because the bundled `node_modules` directory is incomplete (the Vite executable is missing). Run `npm install` only if you want to build locally; existing dependency folders are not included in the ZIP.
