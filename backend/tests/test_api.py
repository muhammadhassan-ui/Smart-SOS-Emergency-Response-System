import json
import smtplib
import os

os.environ["DATABASE_URL"] = "sqlite:///:memory:"
os.environ["JWT_SECRET"] = "test-secret-that-is-long-enough-for-tests"

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from auth import hash_password
from database import Base, get_db
from main import app
from models import User, UserRole


test_engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestSession = sessionmaker(bind=test_engine, autoflush=False, expire_on_commit=False)


def override_get_db():
    db = TestSession()
    try:
        yield db
    finally:
        db.close()


app.dependency_overrides[get_db] = override_get_db


def setup_function():
    Base.metadata.drop_all(test_engine)
    Base.metadata.create_all(test_engine)
    with TestSession() as db:
        db.add(
            User(
                name="Test Administrator",
                email="admin@example.com",
                password_hash=hash_password("safe-test-password"),
                role=UserRole.ADMIN,
            )
        )
        db.commit()


def test_registration_contacts_and_incident_are_persisted_without_smtp():
    with TestClient(app) as client:
        registered = client.post(
            "/api/auth/register",
            json={
                "name": "Alex Example",
                "email": "alex@example.com",
                "password": "a-very-safe-test-password",
            },
        )
        assert registered.status_code == 201
        token = registered.json()["access_token"]
        user_headers = {"Authorization": f"Bearer {token}"}

        contact = client.post(
            "/api/contacts",
            headers=user_headers,
            json={"name": "Sam Example", "email": "sam@example.com"},
        )
        assert contact.status_code == 201
        incident = client.post(
            "/api/incidents",
            headers=user_headers,
            json={
                "category": "MEDICAL_EMERGENCY",
                "latitude": 24.8607,
                "longitude": 67.0011,
            },
        )
        assert incident.status_code == 201
        assert incident.json()["status"] == "ACTIVE"
        assert incident.json()["latitude"] == 24.8607
        assert incident.json()["longitude"] == 67.0011
        assert incident.json()["notifications"][0]["status"] == "SKIPPED"

        duplicate = client.post(
            "/api/incidents",
            headers=user_headers,
            json={"category": "OTHER"},
        )
        assert duplicate.status_code == 409

        removed = client.delete(f"/api/contacts/{contact.json()['id']}", headers=user_headers)
        assert removed.status_code == 204
        assert client.get("/api/contacts", headers=user_headers).json() == []


def test_users_cannot_read_each_others_private_contacts_or_admin_views():
    with TestClient(app) as client:
        first = client.post(
            "/api/auth/register",
            json={"name": "User One", "email": "one@example.com", "password": "first-safe-password"},
        ).json()
        second = client.post(
            "/api/auth/register",
            json={"name": "User Two", "email": "two@example.com", "password": "second-safe-password"},
        ).json()
        first_headers = {"Authorization": f"Bearer {first['access_token']}"}
        second_headers = {"Authorization": f"Bearer {second['access_token']}"}
        contact = client.post(
            "/api/contacts",
            headers=first_headers,
            json={"name": "Private Contact", "email": "private@example.com"},
        )
        assert contact.status_code == 201
        incident = client.post(
            "/api/incidents",
            headers=first_headers,
            json={"category": "PERSONAL_SAFETY"},
        )
        assert incident.status_code == 201
        assert client.get("/api/contacts", headers=second_headers).json() == []
        assert client.get("/api/incidents", headers=second_headers).json() == []
        assert client.delete(
            f"/api/contacts/{contact.json()['id']}", headers=second_headers
        ).status_code == 404
        assert client.post(
            f"/api/incidents/{incident.json()['id']}/cancel", headers=second_headers
        ).status_code == 404
        assert client.get("/api/admin/incidents", headers=first_headers).status_code == 403


def test_admin_can_acknowledge_and_resolve_incident_and_user_can_cancel():
    with TestClient(app) as client:
        user = client.post(
            "/api/auth/register",
            json={"name": "User Three", "email": "three@example.com", "password": "third-safe-password"},
        ).json()
        user_headers = {"Authorization": f"Bearer {user['access_token']}"}
        incident = client.post(
            "/api/incidents",
            headers=user_headers,
            json={"category": "ROAD_ACCIDENT"},
        ).json()
        admin_login = client.post(
            "/api/auth/login",
            json={"email": "admin@example.com", "password": "safe-test-password"},
        )
        admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}

        assert client.get("/api/admin/incidents", headers=admin_headers).json()[0]["user"]["email"] == "three@example.com"
        acknowledged = client.patch(
            f"/api/admin/incidents/{incident['id']}/status",
            headers=admin_headers,
            json={"status": "ACKNOWLEDGED"},
        )
        assert acknowledged.status_code == 200
        resolved = client.patch(
            f"/api/admin/incidents/{incident['id']}/status",
            headers=admin_headers,
            json={"status": "RESOLVED"},
        )
        assert resolved.json()["status"] == "RESOLVED"

        next_incident = client.post(
            "/api/incidents",
            headers=user_headers,
            json={"category": "PERSONAL_SAFETY"},
        ).json()
        cancelled = client.post(
            f"/api/incidents/{next_incident['id']}/cancel", headers=user_headers
        )
        assert cancelled.json()["status"] == "CANCELLED"
        assert client.get("/api/admin/overview", headers=admin_headers).json() == {
            "active_count": 0,
            "acknowledged_count": 0,
            "resolved_count": 1,
            "cancelled_count": 1,
        }


def test_smtp_failure_is_recorded_without_losing_the_emergency(monkeypatch):
    class BrokenSMTP:
        def __init__(self, *_args, **_kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def starttls(self, **_kwargs):
            pass

        def login(self, *_args):
            pass

        def send_message(self, _message):
            raise smtplib.SMTPException("simulated delivery failure")

    monkeypatch.setattr("services.notifications.smtplib.SMTP", BrokenSMTP)
    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")
    monkeypatch.setenv("SMTP_PORT", "587")
    monkeypatch.setenv("SMTP_USERNAME", "sender@example.com")
    monkeypatch.setenv("SMTP_PASSWORD", "test-only-password")
    monkeypatch.setenv("SMTP_FROM", "sender@example.com")

    with TestClient(app) as client:
        user = client.post(
            "/api/auth/register",
            json={"name": "User Mail", "email": "mail@example.com", "password": "mail-test-password"},
        ).json()
        headers = {"Authorization": f"Bearer {user['access_token']}"}
        contact = client.post(
            "/api/contacts",
            headers=headers,
            json={"name": "Inbox Owner", "email": "inbox@example.com"},
        )
        assert contact.status_code == 201
        response = client.post(
            "/api/incidents",
            headers=headers,
            json={"category": "OTHER", "latitude": 1, "longitude": 2},
        )
        assert response.status_code == 201
        assert response.json()["status"] == "ACTIVE"
        assert response.json()["notifications"][0]["status"] == "FAILED"
        assert response.json()["notifications"][0]["error_message"] == "simulated delivery failure"


def test_configured_smtp_email_contains_the_location_and_is_recorded_as_sent(monkeypatch):
    sent_messages = []

    class FakeSMTP:
        def __init__(self, *_args, **_kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def starttls(self, **_kwargs):
            pass

        def login(self, *_args):
            pass

        def send_message(self, message):
            sent_messages.append(message)

    monkeypatch.setattr("services.notifications.smtplib.SMTP", FakeSMTP)
    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")
    monkeypatch.setenv("SMTP_PORT", "587")
    monkeypatch.setenv("SMTP_USERNAME", "sender@example.com")
    monkeypatch.setenv("SMTP_PASSWORD", "test-only-password")
    monkeypatch.setenv("SMTP_FROM", "sender@example.com")

    with TestClient(app) as client:
        user = client.post(
            "/api/auth/register",
            json={"name": "User Mail", "email": "sent@example.com", "password": "mail-test-password"},
        ).json()
        headers = {"Authorization": f"Bearer {user['access_token']}"}
        client.post(
            "/api/contacts",
            headers=headers,
            json={"name": "Inbox Owner", "email": "inbox@example.com"},
        )
        response = client.post(
            "/api/incidents",
            headers=headers,
            json={"category": "MEDICAL_EMERGENCY", "latitude": 24.86, "longitude": 67.00},
        )
        assert response.status_code == 201
        assert response.json()["notifications"][0]["status"] == "SENT"

    assert len(sent_messages) == 1
    content = sent_messages[0].get_content()
    assert "User Mail" in content
    assert "Medical Emergency" in content
    assert "24.86, 67.0" in content
    assert "https://www.google.com/maps?q=24.86,67.0" in content


def test_gemini_suggestion_sends_only_opted_in_note_with_small_output_budget(monkeypatch):
    captured = {}

    class FakeResponse:
        status_code = 200
        is_error = False

        def json(self):
            return {
                "candidates": [
                    {
                        "content": {
                            "parts": [
                                {
                                    "text": json.dumps(
                                        {
                                            "category": "MEDICAL_EMERGENCY",
                                            "summary": "Ankle pain after a vehicle collision.",
                                        }
                                    )
                                }
                            ]
                        }
                    }
                ],
                "usageMetadata": {"promptTokenCount": 89, "candidatesTokenCount": 13},
            }

    def fake_post(url, *, headers, json, timeout):
        captured.update(url=url, headers=headers, payload=json, timeout=timeout)
        return FakeResponse()

    monkeypatch.setenv("GEMINI_API_KEY", "test-only-gemini-key")
    monkeypatch.setattr("services.gemini.httpx.post", fake_post)

    with TestClient(app) as client:
        user = client.post(
            "/api/auth/register",
            json={"name": "AI Test User", "email": "ai-test@example.com", "password": "ai-test-password"},
        ).json()
        response = client.post(
            "/api/ai/suggest",
            headers={"Authorization": f"Bearer {user['access_token']}"},
            json={"details": "A vehicle struck me; my ankle hurts."},
        )

    assert response.status_code == 200
    assert response.json() == {
        "category": "MEDICAL_EMERGENCY",
        "summary": "Ankle pain after a vehicle collision.",
        "input_tokens": 89,
        "output_tokens": 13,
    }
    assert captured["headers"]["x-goog-api-key"] == "test-only-gemini-key"
    assert "test-only-gemini-key" not in captured["url"]
    assert captured["timeout"] == 8.0
    assert captured["payload"]["contents"] == [
        {"parts": [{"text": "A vehicle struck me; my ankle hurts."}]}
    ]
    assert captured["payload"]["generationConfig"]["maxOutputTokens"] == 96
    outgoing = json.dumps(captured["payload"])
    assert "ai-test@example.com" not in outgoing
    assert "latitude" not in outgoing and "longitude" not in outgoing


def test_gemini_missing_key_is_explicit_and_never_calls_provider(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.setattr(
        "services.gemini.httpx.post",
        lambda *_args, **_kwargs: (_ for _ in ()).throw(AssertionError("provider must not be called")),
    )

    with TestClient(app) as client:
        user = client.post(
            "/api/auth/register",
            json={"name": "AI Test User", "email": "ai-no-key@example.com", "password": "ai-test-password"},
        ).json()
        response = client.post(
            "/api/ai/suggest",
            headers={"Authorization": f"Bearer {user['access_token']}"},
            json={"details": "A short synthetic test note."},
        )

    assert response.status_code == 503
    assert "GEMINI_API_KEY" in response.json()["detail"]
