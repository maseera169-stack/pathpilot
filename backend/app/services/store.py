from datetime import datetime, timezone
from typing import Any
from ..extensions import db
from ..utils.errors import ApiError


def now():
    return datetime.now(timezone.utc)


def assignment_student_ids(assignment: dict[str, Any]) -> set[str]:
    """Return student IDs from both current and legacy assignment records."""
    ids = set()
    student_id = assignment.get("studentId")
    if student_id:
        ids.add(str(student_id))
    student_ids = assignment.get("studentIds") or []
    if isinstance(student_ids, (list, tuple, set)):
        ids.update(str(uid) for uid in student_ids if uid)
    return ids


def project_for_user(project_id: str, user: dict[str, Any], write: bool = False) -> tuple[Any, dict[str, Any]]:
    ref = db.collection("projects").document(project_id)
    snap = ref.get()
    if not snap.exists:
        raise ApiError("Project not found.", 404)
    project = snap.to_dict()
    is_owner = project.get("ownerId") == user["uid"]
    is_member = user.get("role") == "student" and user["uid"] in project.get("memberIds", [])
    if user["role"] != "admin" and not is_owner and not is_member:
        assignments = list(db.collection("facultyAssignments").where("facultyId", "==", user["uid"]).stream()) if user.get("role") == "faculty" else []
        assigned_student_ids = set().union(*(assignment_student_ids(item.to_dict() or {}) for item in assignments)) if assignments else set()
        assigned_project_ids = {item.to_dict().get("projectId") for item in assignments if item.to_dict().get("projectId")}
        project_students = {project.get("ownerId"), *(project.get("memberIds") or [])}
        has_assignment = project_id in assigned_project_ids or bool(project_students.intersection(assigned_student_ids))
        if write or user["role"] != "faculty" or not has_assignment:
            raise ApiError("You do not have access to this project.", 403)
    return ref, project


def serialize(doc: Any) -> dict[str, Any]:
    value = doc.to_dict() or {}
    value["id"] = doc.id
    for key, item in list(value.items()):
        if hasattr(item, "isoformat"):
            value[key] = item.isoformat()
    return value
