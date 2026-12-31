from datetime import datetime, timezone, timedelta
import re
import bcrypt
import jwt
from flask import Blueprint, current_app, g, jsonify
from pymongo.errors import DuplicateKeyError
from ..extensions import db
from ..middleware.auth import require_auth
from ..utils.validation import json_body, required_text

bp = Blueprint("auth", __name__)


def issue_token(user):
    now = datetime.now(timezone.utc)
    token = jwt.encode({"sub": user["uid"], "iat": now, "exp": now + timedelta(seconds=current_app.config["JWT_ACCESS_TOKEN_EXPIRES"])}, current_app.config["SECRET_KEY"], algorithm="HS256")
    return token


def public_user(user):
    keys = ("uid", "email", "name", "role", "facultyAccessRequestStatus")
    return {key: user[key] for key in keys if key in user}


def _registration_profile(data):
    """Collect optional student details; account creation must not require skills or interests."""
    profile = data.get("profile") or {}
    if not isinstance(profile, dict):
        return None, "Academic details must be a valid object."
    cleaned = {}
    limits = {"rollNumber": 40, "department": 120, "program": 120, "bio": 1000, "github": 250, "previousProjectExperience": 2000}
    for key, maximum in limits.items():
        value = profile.get(key, "")
        if value is None:
            value = ""
        if not isinstance(value, str) or len(value) > maximum:
            return None, f"{key} is too long or invalid."
        cleaned[key] = value.strip()
    year = profile.get("year", "")
    if year in (None, ""):
        cleaned["year"] = ""
    else:
        try:
            year = int(year)
        except (TypeError, ValueError):
            return None, "Academic year must be between 1 and 5."
        if year < 1 or year > 5:
            return None, "Academic year must be between 1 and 5."
        cleaned["year"] = year
    # Keep legacy fields empty for compatibility with existing project/AI services.
    cleaned["interests"] = ""
    cleaned["skills"] = []
    cleaned["programmingLanguages"] = []
    return cleaned, None


@bp.post("/auth/register")
def register():
    data = json_body(["name", "email", "password"])
    name = required_text(data, "name", 120)
    email = required_text(data, "email", 254).lower()
    password = data.get("password")
    requested_role = data.get("role", "student")
    if requested_role not in ("student", "faculty"):
        return jsonify({"error": "Choose Student or Faculty registration."}), 400
    request_faculty = data.get("requestFacultyAccess", False)
    if requested_role == "faculty":
        request_faculty = True
    if not isinstance(request_faculty, bool):
        return jsonify({"error": "requestFacultyAccess must be true or false."}), 400
    if requested_role == "student" and request_faculty:
        requested_role = "faculty"
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        return jsonify({"error": "Enter a valid email address."}), 400
    if not isinstance(password, str) or len(password) < 8 or len(password.encode("utf-8")) > 72:
        return jsonify({"error": "Password must be between 8 and 72 characters."}), 400
    # Faculty registration is a request for approval, not immediate faculty access.
    # Faculty applicants do not need to complete the student academic profile.
    if request_faculty:
        profile = None
        profile_error = None
    else:
        profile, profile_error = _registration_profile(data)
    if profile_error:
        return jsonify({"error": profile_error}), 400
    # Faculty applicants are stored with the faculty role immediately, but
    # remain blocked from faculty APIs until an administrator approves them.
    role = "faculty" if request_faculty else "student"
    ref = db.collection("users").document()
    created_at = datetime.now(timezone.utc)
    user = {"uid": ref.id, "email": email, "name": name, "role": role, "passwordHash": bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode(), "createdAt": created_at, "updatedAt": created_at}
    if request_faculty:
        university_id = str((data.get("profile") or {}).get("universityId", "")).strip()
        if not university_id or len(university_id) > 80:
            return jsonify({"error": "Enter a valid university ID."}), 400
        user["universityId"] = university_id
        user["facultyAccessRequestStatus"] = "PENDING"
    try:
        ref.set(user)
    except DuplicateKeyError:
        return jsonify({"error": "An account already uses that email."}), 409
    if profile is not None:
        try:
            db.collection("studentProfiles").document(ref.id).set({**profile, "uid": ref.id, "createdAt": created_at, "updatedAt": created_at})
        except Exception:
            ref.delete()
            raise
    if request_faculty:
        db.collection("facultyAccessRequests").document().set({"userId": ref.id, "name": name, "email": email, "universityId": user.get("universityId", ""), "status": "PENDING", "createdAt": created_at, "updatedAt": created_at})
    safe = public_user(user)
    return jsonify({"token": issue_token(safe), "user": safe, "message": "Faculty request submitted and is awaiting administrator approval." if request_faculty else "Account created successfully."}), 201


@bp.post("/auth/faculty-access-request")
@require_auth("student")
def request_faculty_access():
    if g.user.get("role") != "student":
        return jsonify({"error": "Only student accounts can request faculty access."}), 403
    if g.user.get("facultyAccessRequestStatus") == "PENDING":
        return jsonify({"error": "Your faculty access request is already pending."}), 409
    timestamp = datetime.now(timezone.utc)
    request_ref = db.collection("facultyAccessRequests").document()
    record = {"userId": g.user["uid"], "name": g.user.get("name", ""), "email": g.user.get("email", ""), "status": "PENDING", "createdAt": timestamp, "updatedAt": timestamp}
    request_ref.set(record)
    db.collection("users").document(g.user["uid"]).update({"facultyAccessRequestStatus": "PENDING", "updatedAt": timestamp})
    return jsonify({"request": {**record, "id": request_ref.id}, "message": "Faculty access request submitted for admin review."}), 201


@bp.post("/auth/login")
def login():
    data = json_body(["email", "password"])
    email = str(data.get("email", "")).strip().lower()
    requested_role = data.get("requestedRole")
    if requested_role not in (None, "student", "faculty", "admin"):
        return jsonify({"error": "Choose a valid workspace."}), 400
    user_doc = db.collection("users").collection.find_one({"email": email})
    password = data.get("password", "")
    if not user_doc or not isinstance(password, str) or len(password.encode("utf-8")) > 72 or not bcrypt.checkpw(password.encode(), user_doc.get("passwordHash", "").encode()):
        return jsonify({"error": "The email or password is incorrect."}), 401
    user = {**user_doc, "uid": str(user_doc["_id"])}
    if requested_role == "faculty":
        status = user.get("facultyAccessRequestStatus")
        if status == "PENDING":
            return jsonify({"error": "Your Faculty request is pending admin approval. You can sign in after it is approved."}), 403
        if status == "REJECTED":
            return jsonify({"error": "Your Faculty request was not approved. Please contact the administrator."}), 403
        if user.get("role") != "faculty" or status != "APPROVED":
            return jsonify({"error": "This account does not have approved Faculty access. Register from the Faculty workspace first."}), 403
    elif requested_role and user.get("role") != requested_role:
        return jsonify({"error": f"This account is not registered for the {requested_role.title()} workspace."}), 403
    safe = public_user(user)
    return jsonify({"token": issue_token(safe), "user": safe})


@bp.get("/auth/me")
@require_auth()
def me(): return jsonify({"user": public_user(g.user)})


@bp.patch("/auth/me")
@require_auth()
def update_me():
    name = required_text(json_body(), "name", 120)
    db.collection("users").document(g.user["uid"]).update({"name": name, "updatedAt": datetime.now(timezone.utc)})
    return jsonify({"user": {**public_user(g.user), "name": name}})
