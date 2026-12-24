import uuid
from datetime import datetime, time
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=200)


class OwnerSignupIn(BaseModel):
    restaurant_name: str = Field(min_length=1, max_length=200)
    slug: str = Field(min_length=2, max_length=100, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    owner_name: str = Field(min_length=1, max_length=200)
    email: EmailStr
    password: str = Field(min_length=8, max_length=200)
    fssai_number: str | None = Field(default=None, pattern=r"^[0-9]{14}$")
    gstin: str | None = Field(default=None, pattern=r"^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$")

    @field_validator("restaurant_name", "owner_name")
    @classmethod
    def trim_required_names(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("This field is required.")
        return value

    @field_validator("slug")
    @classmethod
    def normalize_slug(cls, value: str) -> str:
        return value.strip().lower()

    @field_validator("fssai_number", "gstin", mode="before")
    @classmethod
    def normalize_registration_number(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip().upper()
        return value or None


class CustomerSignupIn(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=1, max_length=200)
    password: str = Field(min_length=8, max_length=200)
    phone: str | None = Field(default=None, min_length=7, max_length=30)

    @field_validator("full_name")
    @classmethod
    def trim_customer_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Name is required.")
        return value


class CustomerLoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=200)


class CustomerOrderLineIn(BaseModel):
    menu_item_id: uuid.UUID
    variant_id: uuid.UUID | None = None
    addon_ids: list[uuid.UUID] = Field(default_factory=list, max_length=20)
    quantity: int = Field(ge=1, le=50)
    instructions: str | None = Field(default=None, max_length=300)


class CustomerOrderIn(BaseModel):
    fulfillment: Literal["pickup", "delivery"]
    phone: str = Field(min_length=7, max_length=30)
    delivery_address: str | None = Field(default=None, max_length=1000)
    note: str | None = Field(default=None, max_length=500)
    items: list[CustomerOrderLineIn] = Field(min_length=1, max_length=50)

    @field_validator("delivery_address")
    @classmethod
    def require_delivery_address(cls, value, info):
        if info.data.get("fulfillment") == "delivery" and not (value or "").strip():
            raise ValueError("A delivery address is required.")
        return value


class ReservationIn(BaseModel):
    starts_at: datetime
    party_size: int = Field(ge=1, le=50)
    phone: str = Field(min_length=7, max_length=30)
    note: str | None = Field(default=None, max_length=500)


class ReservationResponseIn(BaseModel):
    action: Literal["confirm", "cancel"]
    token: str = Field(min_length=20, max_length=100)


class ReservationStatusIn(BaseModel):
    status: Literal["restaurant_confirmed", "cancelled", "checked_in", "completed", "no_show"]


class CustomerOrderStatusIn(BaseModel):
    status: Literal["accepted", "preparing", "ready", "out_for_delivery", "completed", "cancelled"]


class RefreshIn(BaseModel):
    refresh_token: str


class ActivationIn(BaseModel):
    display_name: str = Field(default="Host", min_length=1, max_length=60)
    party_size: int | None = Field(default=None, ge=1, le=50)


class JoinIn(BaseModel):
    table_id: uuid.UUID
    code: str = Field(min_length=4, max_length=10, pattern=r"^\d+$")
    display_name: str = Field(default="Guest", min_length=1, max_length=60)


class ApproveIn(BaseModel):
    approve: bool = True
    session_id: uuid.UUID | None = None
    table_ids: list[uuid.UUID] | None = Field(default=None, min_length=1, max_length=50)


class CartAddIn(BaseModel):
    menu_item_id: uuid.UUID
    variant_id: uuid.UUID | None = None
    addon_ids: list[uuid.UUID] = []
    quantity: int = Field(default=1, ge=1, le=50)
    instructions: str | None = Field(default=None, max_length=300)


class CartPatchIn(BaseModel):
    quantity: int | None = Field(default=None, ge=0, le=50)
    delta: int | None = Field(default=None, ge=-50, le=50)
    instructions: str | None = Field(default=None, max_length=300)


class OrderIn(BaseModel):
    note: str | None = Field(default=None, max_length=300)


class StatusIn(BaseModel):
    status: Literal["accepted", "preparing", "ready", "served", "cancelled"]
    reason: str | None = Field(default=None, max_length=200)


class ServiceIn(BaseModel):
    type: Literal["need_waiter", "need_water", "extra_plates", "cutlery", "assistance", "other"]
    note: str | None = Field(default=None, max_length=300)


class ServicePatchIn(BaseModel):
    status: Literal["acknowledged", "resolved"]


class VerifyPaymentIn(BaseModel):
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str


class OfflinePaymentIn(BaseModel):
    method: Literal["cash", "card_pos", "upi_pos"]
    amount: Decimal | None = Field(default=None, gt=0)


class RefundIn(BaseModel):
    amount: Decimal | None = Field(default=None, gt=0)
    reason: str | None = Field(default=None, max_length=300)


class GameRoomIn(BaseModel):
    game: str
    scope: Literal["single", "table", "restaurant"] = "table"


class GameActionIn(BaseModel):
    model_config = ConfigDict(extra="allow")


# -------- management --------
class CategoryIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    sort_order: int = 0
    is_active: bool = True


class VariantIn(BaseModel):
    name: str = Field(max_length=100)
    price_delta: Decimal = Decimal("0")
    is_default: bool = False


class AddonIn(BaseModel):
    name: str = Field(max_length=100)
    price: Decimal = Field(default=Decimal("0"), ge=0)


class ItemIn(BaseModel):
    category_id: uuid.UUID
    name: str = Field(min_length=1, max_length=200)
    description: str | None = None
    price: Decimal = Field(ge=0, max_digits=10, decimal_places=2)
    image_url: str | None = Field(default=None, max_length=500)
    ingredients: list[str] = []
    allergens: list[str] = []
    is_veg: bool = True
    spice_level: int = Field(default=0, ge=0, le=3)
    prep_time_minutes: int = Field(default=15, ge=1, le=240)
    is_popular: bool = False
    is_bestseller: bool = False
    is_featured: bool = False
    is_available: bool = True
    stock_quantity: int | None = Field(default=None, ge=0)
    sort_order: int = 0
    pairs_with: list[uuid.UUID] = []
    variants: list[VariantIn] | None = None
    addons: list[AddonIn] | None = None


class TableIn(BaseModel):
    number: int = Field(ge=1, le=9999)
    label: str | None = Field(default=None, max_length=100)
    capacity: int = Field(default=4, ge=1, le=50)


class StaffIn(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=1, max_length=200)
    password: str = Field(min_length=8, max_length=200)
    role: Literal["owner", "manager", "waiter", "kitchen"]


class StaffPatchIn(BaseModel):
    role: Literal["owner", "manager", "waiter", "kitchen"] | None = None
    is_active: bool | None = None
    password: str | None = Field(default=None, min_length=8, max_length=200)


class SettingsIn(BaseModel):
    tax_percent: Decimal | None = Field(default=None, ge=0, le=100)
    service_charge_percent: Decimal | None = Field(default=None, ge=0, le=100)
    discount_percent: Decimal | None = Field(default=None, ge=0, le=100)
    session_code_length: int | None = Field(default=None, ge=4, le=10)
    session_code_ttl_minutes: int | None = Field(default=None, ge=1, le=240)
    session_idle_expiry_hours: int | None = Field(default=None, ge=1, le=48)


class DailyOnlineHoursIn(BaseModel):
    closed: bool = False
    opens_at: time | None = None
    closes_at: time | None = None

    @model_validator(mode="after")
    def validate_opening_times(self):
        if not self.closed and (self.opens_at is None or self.closes_at is None):
            raise ValueError("Set both opening and closing times, or mark the day closed.")
        if not self.closed and self.opens_at == self.closes_at:
            raise ValueError("Opening and closing times must be different.")
        return self


class OnlineOrderSettingsIn(BaseModel):
    enabled: bool
    hours: dict[Literal["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"], DailyOnlineHoursIn] | None

    @model_validator(mode="after")
    def require_all_weekdays(self):
        if self.hours is not None and set(self.hours) != {
            "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"
        }:
            raise ValueError("Opening hours must include every day of the week.")
        return self


class WifiIn(BaseModel):
    ssid: str = Field(min_length=1, max_length=100)
    password: str | None = Field(default=None, max_length=200)
    security: str = "WPA2"
    instructions: str | None = None
    is_enabled: bool = True


class RestaurantIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    slug: str = Field(min_length=2, max_length=100, pattern=r"^[a-z0-9-]+$")
    tagline: str | None = None
    address: str | None = None
    owner_email: EmailStr
    owner_name: str
    owner_password: str = Field(min_length=8)
    fssai_number: str | None = Field(default=None, pattern=r"^[0-9]{14}$")
    gstin: str | None = Field(default=None, pattern=r"^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$")

    @field_validator("fssai_number", "gstin", mode="before")
    @classmethod
    def normalize_registration_number(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip().upper()
        return value or None


class RestaurantPatchIn(BaseModel):
    name: str | None = None
    tagline: str | None = None
    logo_url: str | None = None
    cover_url: str | None = None
    address: str | None = None
    fssai_number: str | None = Field(default=None, pattern=r"^[0-9]{14}$")
    gstin: str | None = Field(default=None, pattern=r"^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$")
    is_active: bool | None = None

    @field_validator("fssai_number", "gstin", mode="before")
    @classmethod
    def normalize_registration_number(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip().upper()
        return value or None


class RestaurantLogoUploadIn(BaseModel):
    image_data_url: str = Field(min_length=1, max_length=2_800_000)
