# PathPilot role-based entry and access setup

## What is included
- A PathPilot welcome screen with Student, Faculty and Administrator choices.
- Role-specific sign-in URLs: `/login/student`, `/login/faculty`, `/login/admin`.
- Student sign-in opens the existing student workspace and its existing project/AI-agent features.
- Faculty sign-in opens the faculty dashboard. The API returns projects belonging to students assigned to that faculty account.
- Admin sign-in opens the administration dashboard. Admins can view registered students and approved faculty and map a student to a faculty member. The mapping is saved in the existing `facultyAssignments` database collection.
- A student assigned before creating a project is still listed on the faculty dashboard; their project appears after they create it.

## First administrator account
The app deliberately does not contain a hard-coded administrator password. Create the initial admin account once, using the backend's existing bootstrap script:

```powershell
cd iiproj\backend
python create_admin.py
```

Enter the administrator email, display name and password when prompted. Keep these credentials private. The script prevents creating a second first-admin account.

## Faculty account
A faculty account must exist with the `faculty` role. A user can request faculty access during student registration. Sign in as the administrator, approve the request under **Faculty requests**, then that user can sign in using **Faculty** on the welcome screen.

## Student-to-faculty mapping
1. Sign in as Administrator.
2. Open **Student–Faculty Mapping**.
3. Select an approved faculty member and a registered student.
4. Save the assignment.
5. The selected faculty member will see that student and their project activity in the faculty dashboard.

## Validation status
Python backend files passed `python -m compileall`. A frontend production build and live browser/database test were not run in this environment because frontend dependencies were not installed. Existing `.env` values, MongoDB connectivity and credentials are still required.
