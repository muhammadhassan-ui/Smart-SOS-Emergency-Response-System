from datetime import datetime
from enum import Enum

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from models import IncidentCategory, IncidentStatus, NotificationStatus, UserRole


class RegisterInput(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    email: EmailStr = Field(max_length=255)
    password: str = Field(min_length=10, max_length=128)

    @field_validator("name")
    @classmethod
    def trim_name(cls, value: str) -> str:
        value = value.strip()
        if len(value) < 2:
            raise ValueError("Name must contain at least two non-space characters.")
        return value


class LoginInput(BaseModel):
    email: EmailStr = Field(max_length=255)
    password: str = Field(min_length=1, max_length=128)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    email: EmailStr
    role: UserRole
    created_at: datetime


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class ContactInput(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    email: EmailStr = Field(max_length=255)
    phone: str | None = Field(default=None, max_length=30)

    @field_validator("name")
    @classmethod
    def trim_name(cls, value: str) -> str:
        value = value.strip()
        if len(value) < 2:
            raise ValueError("Name must contain at least two non-space characters.")
        return value


class ContactOut(ContactInput):
    model_config = ConfigDict(from_attributes=True)
    id: int
    created_at: datetime


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    recipient_email: EmailStr
    status: NotificationStatus
    error_message: str | None
    attempted_at: datetime


class IncidentInput(BaseModel):
    category: IncidentCategory
    details: str | None = Field(default=None, max_length=1000)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)

    @model_validator(mode="after")
    def coordinates_are_a_pair(self):
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Latitude and longitude must both be provided together.")
        return self


class AISuggestionInput(BaseModel):
    details: str = Field(min_length=1, max_length=500)

    @field_validator("details")
    @classmethod
    def trim_details(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Enter a short description before requesting an AI suggestion.")
        return value


class AISuggestionOut(BaseModel):
    category: IncidentCategory
    summary: str = Field(min_length=1, max_length=180)
    input_tokens: int | None = Field(default=None, ge=0)
    output_tokens: int | None = Field(default=None, ge=0)

    @field_validator("summary")
    @classmethod
    def trim_summary(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("AI returned an empty summary.")
        return value


class IncidentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    user_id: int
    category: IncidentCategory
    details: str | None
    latitude: float | None
    longitude: float | None
    status: IncidentStatus
    created_at: datetime
    acknowledged_at: datetime | None
    resolved_at: datetime | None
    cancelled_at: datetime | None
    notifications: list[NotificationOut] = Field(default_factory=list)


class AdminIncidentOut(IncidentOut):
    user: UserOut


class OverviewOut(BaseModel):
    active_count: int
    acknowledged_count: int
    resolved_count: int
    cancelled_count: int


class IncidentStatusInput(BaseModel):
    status: IncidentStatus
