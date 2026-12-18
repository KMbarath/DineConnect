"""Idempotent seed. Roles/games always; demo restaurant only when SEED_DEMO_DATA=true (never in production)."""
import logging
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import hash_password, new_qr_token
from app.database.session import SessionLocal
from app.models import (MenuCategory, MenuItem, MenuItemAddon, MenuItemImage, MenuItemVariant, Restaurant, RestaurantSettings, RestaurantStaff,
                        RestaurantTable, RestaurantWifiSettings, Role, TableQRCode, User, UserRole)
from app.services.games import ensure_games

log = logging.getLogger("seed")
ROLES = {"super_admin": "Platform administrator", "owner": "Restaurant owner", "manager": "Restaurant manager", "waiter": "Floor staff", "kitchen": "Kitchen staff"}

MENU = {
    "Starters": [("Paneer Tikka", "Smoky tandoor-grilled cottage cheese with peppers.", 260, True, 1, ["paneer", "yoghurt", "capsicum", "spices"], ["dairy"], 15, 1),
                 ("Chicken 65", "Crisp South Indian fried chicken with curry leaf.", 280, False, 2, ["chicken", "curry leaf", "chilli"], [], 15, 1),
                 ("Crispy Corn", "Golden corn kernels tossed with pepper and spring onion.", 180, True, 1, ["corn", "pepper", "spring onion"], [], 10, 0)],
    "Main Course": [("Butter Chicken", "Tender chicken in a silky tomato-butter gravy.", 340, False, 1, ["chicken", "tomato", "butter", "cream"], ["dairy"], 20, 1),
                    ("Dal Makhani", "Slow-cooked black lentils finished with cream.", 260, True, 0, ["black lentils", "kidney beans", "cream"], ["dairy"], 20, 1),
                    ("Palak Paneer", "Cottage cheese in spiced spinach purée.", 280, True, 1, ["spinach", "paneer", "garlic"], ["dairy"], 18, 0)],
    "Biryani": [("Hyderabadi Chicken Biryani", "Dum-cooked basmati layered with marinated chicken.", 360, False, 2, ["basmati", "chicken", "saffron", "mint"], ["dairy"], 30, 1),
                ("Veg Dum Biryani", "Seasonal vegetables and fragrant basmati, sealed and slow-cooked.", 290, True, 1, ["basmati", "vegetables", "saffron"], ["dairy"], 25, 0)],
    "Pizza": [("Margherita", "San Marzano tomato, mozzarella and basil.", 320, True, 0, ["tomato", "mozzarella", "basil"], ["gluten", "dairy"], 18, 0),
              ("Pepperoni Feast", "Loaded with pepperoni and mozzarella.", 420, False, 1, ["pepperoni", "mozzarella", "tomato"], ["gluten", "dairy"], 20, 0)],
    "Burgers": [("Veg Burger", "Crisp veggie patty, lettuce, tomato and house sauce.", 190, True, 0, ["veg patty", "lettuce", "tomato", "bun"], ["gluten"], 12, 0),
                ("Classic Chicken Burger", "Juicy grilled chicken with cheese and pickles.", 240, False, 1, ["chicken", "cheese", "pickles", "bun"], ["gluten", "dairy"], 14, 0),
                ("French Fries", "Skin-on fries with sea salt.", 120, True, 0, ["potato", "salt"], [], 10, 0)],
    "Desserts": [("Chocolate Brownie", "Warm fudgy brownie with vanilla ice cream.", 180, True, 0, ["chocolate", "flour", "butter"], ["gluten", "dairy", "eggs"], 10, 0),
                 ("Gulab Jamun", "Two warm milk dumplings in cardamom syrup.", 120, True, 0, ["milk solids", "sugar", "cardamom"], ["dairy", "gluten"], 8, 0)],
    "Beverages": [("Cold Coffee", "Chilled coffee blended with milk and ice cream.", 150, True, 0, ["coffee", "milk", "ice cream"], ["dairy"], 6, 0),
                  ("Fresh Lime Soda", "Sweet, salted or mixed.", 90, True, 0, ["lime", "soda"], [], 4, 0),
                  ("Masala Chai", "Ginger-cardamom tea.", 60, True, 0, ["tea", "milk", "ginger"], ["dairy"], 5, 0)],
    "Special Offers": [("Family Combo", "2 starters, 2 mains, 1 biryani and 4 drinks.", 1499, False, 1, ["chef's selection"], [], 35, 0)],
}
FLAGS = {"Butter Chicken": "bestseller", "Hyderabadi Chicken Biryani": "bestseller", "Paneer Tikka": "popular", "Margherita": "popular", "Chocolate Brownie": "popular", "Family Combo": "featured", "Cold Coffee": "featured"}


def seed_core(db: Session):
    for name, desc in ROLES.items():
        if not db.scalar(select(Role).where(Role.name == name)):
            db.add(Role(name=name, description=desc))
    db.flush()
    ensure_games(db)
    cfg = get_settings()
    if cfg.seed_superadmin_password and not db.scalar(select(User).where(User.email == cfg.seed_superadmin_email)):
        u = User(email=cfg.seed_superadmin_email, full_name="Platform Admin", password_hash=hash_password(cfg.seed_superadmin_password))
        db.add(u)
        db.flush()
        db.add(UserRole(user_id=u.id, role_id=db.scalar(select(Role.id).where(Role.name == "super_admin"))))
    db.commit()


def seed_demo(db: Session):
    cfg = get_settings()
    if db.scalar(select(Restaurant).where(Restaurant.slug == "the-grand-kitchen")) or not cfg.seed_demo_password:
        return
    r = Restaurant(name="The Grand Kitchen", slug="the-grand-kitchen", tagline="Wood-fired. Slow-cooked. Shared.", address="12 Beach Road, Cuddalore, Tamil Nadu")
    db.add(r)
    db.flush()
    db.add(RestaurantSettings(restaurant_id=r.id, tax_percent=Decimal("5"), service_charge_percent=Decimal("5")))
    db.add(RestaurantWifiSettings(restaurant_id=r.id, ssid="GrandKitchen-Guest", password="welcome2026", instructions="Choose GrandKitchen-Guest in your Wi-Fi settings and enter the password."))
    for email, name, role in [("owner@grandkitchen.demo", "Asha Owner", "owner"), ("manager@grandkitchen.demo", "Ravi Manager", "manager"), ("waiter@grandkitchen.demo", "Wendy Waiter", "waiter"),
                              ("kitchen@grandkitchen.demo", "Kiran Kitchen", "kitchen")]:
        u = User(email=email, full_name=name, password_hash=hash_password(cfg.seed_demo_password))
        db.add(u)
        db.flush()
        db.add(RestaurantStaff(restaurant_id=r.id, user_id=u.id, role_id=db.scalar(select(Role.id).where(Role.name == role))))
    for n in range(1, 13):
        t = RestaurantTable(restaurant_id=r.id, number=n, capacity=2 if n <= 4 else 4 if n <= 9 else 6)
        db.add(t)
        db.flush()
        db.add(TableQRCode(restaurant_id=r.id, table_id=t.id, token=new_qr_token()))
    for ci, (cat, items) in enumerate(MENU.items()):
        c = MenuCategory(restaurant_id=r.id, name=cat, slug=cat.lower().replace(" ", "-"), sort_order=ci)
        db.add(c)
        db.flush()
        for si, (name, desc, price, veg, spice, ing, alg, prep, _) in enumerate(items):
            f = FLAGS.get(name)
            it = MenuItem(restaurant_id=r.id, category_id=c.id, name=name, description=desc, price=Decimal(price), is_veg=veg, spice_level=spice, ingredients=ing, allergens=alg,
                          prep_time_minutes=prep, is_bestseller=f == "bestseller", is_popular=f in ("popular", "bestseller"), is_featured=f == "featured", sort_order=si)
            db.add(it)
            db.flush()
            if cat == "Beverages" and name == "Cold Coffee":
                db.add(MenuItemVariant(restaurant_id=r.id, item_id=it.id, name="Regular", price_delta=Decimal(0), is_default=True))
                db.add(MenuItemVariant(restaurant_id=r.id, item_id=it.id, name="Large", price_delta=Decimal(40)))
            if cat in ("Pizza", "Burgers") and name != "French Fries":
                db.add(MenuItemAddon(restaurant_id=r.id, item_id=it.id, name="Extra cheese", price=Decimal(40)))
    db.commit()
    log.info("demo restaurant seeded: /r/the-grand-kitchen")


def main():
    logging.basicConfig(level=logging.INFO)
    with SessionLocal() as db:
        seed_core(db)
        if get_settings().seed_demo_data and get_settings().app_env != "production":
            seed_demo(db)


if __name__ == "__main__":
    main()
