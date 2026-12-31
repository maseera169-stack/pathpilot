# PathPilot faculty workflow fix

## What changed
- Faculty registration now creates a `faculty` account with `facultyAccessRequestStatus: PENDING` and does not create or validate a student profile/roll number.
- Registration submits a separate `facultyAccessRequests` record for the admin review queue.
- Faculty login is denied while pending or rejected, and allowed only after approval.
- Faculty API access is also blocked server-side until the request status is `APPROVED`.
- Admin approval updates the account status; rejected requests remain faculty applicants but cannot access faculty APIs.
- Admin dashboard refreshes the request queue periodically and only approved faculty appear in the assignment selector/count.
- Assignment validation requires approved faculty. The assignment index now supports one faculty member being assigned to multiple students.
- Project team details include faculty assigned at student level (not only project-specific assignments), and the student project page renders the team panel.

## Important deployment step
The backend code must be restarted after replacing the project files. MongoDB index initialization replaces the old unique `(facultyId, projectId)` assignment index with `(facultyId, studentId, projectId)` so one faculty member can be mapped to multiple students. Back up the database before deploying changes to a live database.

## Test status
- Python syntax compilation passed for the modified backend modules.
- Full pytest suite could not be run in this environment because required Python packages (starting with `bcrypt`) are not installed and package downloads are unavailable.
- Frontend production build was not run because `node_modules` are not included in the archive and package downloads are unavailable here.
