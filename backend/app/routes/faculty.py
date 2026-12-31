from flask import Blueprint, g, jsonify
from ..extensions import db
from ..middleware.auth import require_auth
from ..services.store import assignment_student_ids, project_for_user, serialize

bp = Blueprint("faculty", __name__)


@bp.get("/faculty/dashboard")
@require_auth("faculty")
def dashboard():
    assignments = list(db.collection("facultyAssignments").where("facultyId", "==", g.user["uid"]).stream())
    assigned_students = set().union(*(assignment_student_ids(a.to_dict() or {}) for a in assignments)) if assignments else set()
    assigned_project_ids = {a.to_dict().get("projectId") for a in assignments if a.to_dict().get("projectId")}
    project_docs = []
    for doc in db.collection("projects").stream():
        project_data = doc.to_dict() or {}
        if doc.id in assigned_project_ids or project_data.get("ownerId") in assigned_students or assigned_students.intersection(project_data.get("memberIds") or []):
            project_docs.append(doc)
    projects = project_docs
    rows = []
    for doc in projects:
        if not doc.exists:
            continue
        project = serialize(doc)
        member_ids = list(dict.fromkeys([project.get("ownerId"), *project.get("memberIds", [])]))
        students = []
        for uid in filter(None, member_ids):
            user_doc = db.collection("users").document(uid).get()
            if user_doc.exists:
                user = user_doc.to_dict() or {}
                students.append({"uid": uid, "name": user.get("name", "Student"), "email": user.get("email", ""), "isOwner": uid == project.get("ownerId")})
        project_assignments = [a.to_dict() or {} for a in assignments if not (a.to_dict() or {}).get("projectId") or (a.to_dict() or {}).get("projectId") == doc.id]
        project_student_ids = set().union(*(assignment_student_ids(item) for item in project_assignments)) if project_assignments else set()
        project_scoped = any(item.get("projectId") == doc.id for item in project_assignments)
        if project_student_ids:
            students = [student for student in students if student.get("uid") in project_student_ids]
        elif not project_scoped:
            students = []
        project["students"] = students
        project["student"] = students[0] if students else {"name": "Student"}
        rows.append(project)
    present = {student.get("uid") for project in rows for student in project.get("students", [])}
    for uid in assigned_students - present:
        student_doc = db.collection("users").document(uid).get()
        if student_doc.exists:
            student_data = student_doc.to_dict() or {}
            rows.append({"id": f"student-{uid}", "title": "No project submitted yet", "status": "Not started", "overallProgress": 0, "health": "Awaiting project", "students": [{"uid": uid, "name": student_data.get("name", "Student"), "email": student_data.get("email", ""), "isOwner": True}]})
    delayed = []
    for project in rows:
        project_milestones = db.collection("milestones").where("projectId", "==", project["id"]).stream()
        if any((milestone.to_dict() or {}).get("status") == "Delayed" for milestone in project_milestones):
            delayed.append(project)
    at_risk = [p for p in rows if p.get("health") == "At Risk" or p.get("planningStatus") == "failed"]
    in_progress = [p for p in rows if p.get("status", "").lower() in ("planned", "in progress")]
    completed = [p for p in rows if p.get("status", "").lower() == "completed"]
    return jsonify({"summary": {"assignedProjects": len(rows), "assignedStudents": len({student["uid"] for p in rows for student in p.get("students", [])}), "inProgress": len(in_progress), "completed": len(completed), "delayed": len(delayed), "atRisk": len(at_risk)}, "projects": rows})


@bp.get("/faculty/projects/<project_id>")
@require_auth("faculty")
def faculty_project(project_id):
    _, project = project_for_user(project_id, g.user)
    project["id"] = project_id
    member_ids = list(dict.fromkeys([project.get("ownerId"), *project.get("memberIds", [])]))
    project["students"] = []
    for uid in filter(None, member_ids):
        user_doc = db.collection("users").document(uid).get()
        if user_doc.exists:
            student = user_doc.to_dict() or {}
            project["students"].append({"uid": uid, "name": student.get("name", "Student"), "email": student.get("email", ""), "isOwner": uid == project.get("ownerId")})
    if g.user["role"] == "faculty":
        assignments = list(db.collection("facultyAssignments").where("facultyId", "==", g.user["uid"]).stream())
        relevant_assignments = [item.to_dict() or {} for item in assignments if not (item.to_dict() or {}).get("projectId") or (item.to_dict() or {}).get("projectId") == project_id]
        allowed_students = set().union(*(assignment_student_ids(item) for item in relevant_assignments)) if relevant_assignments else set()
        project_scoped = any(item.get("projectId") == project_id for item in relevant_assignments)
        if allowed_students:
            project["students"] = [student for student in project["students"] if student.get("uid") in allowed_students]
        elif not project_scoped:
            project["students"] = []
        if not project["students"]:
            return jsonify({"error": "This project is not assigned to your faculty account."}), 403
    project["student"] = project["students"][0] if project["students"] else {"name": "Student"}
    milestones = [serialize(d) for d in db.collection("milestones").where("projectId", "==", project_id).stream()]
    progress = [serialize(d) for d in db.collection("progressUpdates").where("projectId", "==", project_id).stream()]
    risks = [serialize(d) for d in db.collection("riskAssessments").where("projectId", "==", project_id).stream()]
    plan_suggestions = [serialize(d) for d in db.collection("planSuggestions").where("projectId", "==", project_id).stream()]
    check_ins = [serialize(d) for d in db.collection("weeklyCheckIns").where("projectId", "==", project_id).stream()]
    documents = [serialize(d) for d in db.collection("generatedDocuments").where("projectId", "==", project_id).stream()]
    agent_results = [serialize(d) for d in db.collection("agentResults").where("projectId", "==", project_id).stream()]
    blueprint_history = [serialize(d) for d in db.collection("blueprintHistory").where("projectId", "==", project_id).stream()]
    # Faculty/admin project review is strictly read-only: never trigger an AI
    # generation or write project data while viewing a student's workspace.
    stored_summary = project.get("facultySummary") or "No generated summary is available yet."
    generated_at = project.get("facultySummaryGeneratedAt")
    generated_at = generated_at.isoformat() if hasattr(generated_at, "isoformat") else generated_at
    return jsonify({"project": project, "milestones": milestones, "progressUpdates": progress, "riskAssessments": risks, "planSuggestions": plan_suggestions, "weeklyCheckIns": check_ins, "documents": documents, "agentResults": agent_results, "blueprintHistory": blueprint_history, "aiSummary": stored_summary, "summaryGeneratedAt": generated_at, "summaryStale": False})

