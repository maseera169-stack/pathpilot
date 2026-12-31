# PathPilot final role-separation fixes — 29 Dec 2026

This source package preserves the existing project UI and AI workflow while applying focused role and access corrections.

## Changes applied

- Normalize stored account role values to lowercase when authenticating, so legacy `Student` / `Faculty` casing does not incorrectly fail role checks.
- Removed route-level rate-limit decorators from API route files as requested. Authentication and role checks remain enabled.
- Removed the faculty-access request banner and request controls from the student dashboard.
- Kept project creation and project mutations student-only.
- Restricted faculty dashboard and faculty project review routes to approved faculty accounts.
- Restricted project workspace read routes to students and faculty; admin remains in the admin management workspace.
- Added support for both `studentId` and `studentIds` in faculty assignment records.
- Corrected faculty document listing to use read access rather than write access.
- Expanded the faculty read-only project review to include the saved blueprint, AI agent result records, blueprint history, generated document metadata, milestones, risks, progress and weekly check-ins.
- Kept faculty project review read-only; removed the faculty-triggered summary-writing endpoint.

## Run locally

1. Extract this ZIP.
2. Keep your existing `.env` files and MongoDB database configuration; do not replace them with example files.
3. Backend: activate your existing Python environment, install `backend/requirements.txt` if needed, then start Flask using your usual command.
4. Frontend: from `frontend`, run `npm install` if dependencies are not installed, then `npm run dev`.
5. Sign in with a student account and verify project creation before testing faculty and admin accounts.

## Validation note

Python source compilation completed successfully. Full backend tests and frontend production build could not be run in this environment because the uploaded project did not include installed Python/Node dependencies and package installation was unavailable. Validate against your configured MongoDB instance before presenting this as a fully runtime-tested deployment.
