import os

os.environ["DATABASE_URL"] = "sqlite://"  # in-memory database for tests

import pytest
from app import app, db, Product, User


@pytest.fixture
def client():
    with app.app_context():
        db.drop_all()
        db.create_all()
        db.session.add(Product(name="Chettinad Cotton Saree", price=1499, stock=5, fabric="Cotton",
                               weave="Chettinad", occasion="Daily wear", colour="Mustard"))
        db.session.add(Product(name="Kanchipuram Silk Saree", price=12500, stock=1, fabric="Silk",
                               weave="Kanchipuram", occasion="Wedding", colour="Maroon"))
        db.session.commit()
    return app.test_client()


def auth(client, email="asha@example.com"):
    client.post("/api/register", json={"name": "Asha", "email": email, "password": "Secret@123"})
    token = client.post("/api/login", json={"email": email, "password": "Secret@123"}).get_json()["token"]
    return {"Authorization": f"Bearer {token}"}


def test_health(client):
    assert client.get("/health").get_json() == {"status": "ok"}


def test_storefront_is_served(client):
    assert b"Tulsi Saree" in client.get("/").data


def test_duplicate_registration(client):
    auth(client)
    r = client.post("/api/register", json={"name": "A", "email": "asha@example.com", "password": "Another@123"})
    assert r.status_code == 409


def test_short_password_rejected(client):
    r = client.post("/api/register", json={"name": "A", "email": "a@example.com", "password": "short"})
    assert r.status_code == 400


def test_wrong_password(client):
    auth(client)
    r = client.post("/api/login", json={"email": "asha@example.com", "password": "wrong"})
    assert r.status_code == 401


def test_saree_search_and_filters(client):
    assert len(client.get("/api/products?fabric=silk").get_json()) == 1
    assert len(client.get("/api/products?occasion=Wedding&colour=maroon").get_json()) == 1
    assert client.get("/api/products?q=kanchipuram").get_json()[0]["weave"] == "Kanchipuram"
    assert len(client.get("/api/products?max_price=2000").get_json()) == 1
    assert client.get("/api/filters").get_json()["fabric"] == ["Cotton", "Silk"]


def test_cart_requires_login(client):
    assert client.get("/api/cart").status_code == 401


def test_checkout_reduces_stock_and_clears_cart(client):
    h = auth(client)
    client.post("/api/cart", json={"product_id": 1, "quantity": 2}, headers=h)
    assert client.get("/api/cart", headers=h).get_json()["total"] == 2998.0
    r = client.post("/api/orders", json={"name": "Asha", "phone": "9876543210",
                                         "address": "12 Gandhi Road, Chennai – 600001"}, headers=h)
    assert r.status_code == 201 and r.get_json()["total"] == 2998.0
    assert client.get("/api/products/1").get_json()["stock"] == 3
    assert client.get("/api/cart", headers=h).get_json()["items"] == []
    orders = client.get("/api/orders", headers=h).get_json()
    assert orders[0]["payment_method"] == "Cash on Delivery"


def test_cannot_add_more_than_stock(client):
    h = auth(client)
    r = client.post("/api/cart", json={"product_id": 2, "quantity": 3}, headers=h)
    assert r.status_code == 409


def test_last_piece_cannot_be_sold_twice(client):
    h1, h2 = auth(client, "a@example.com"), auth(client, "b@example.com")
    client.post("/api/cart", json={"product_id": 2, "quantity": 1}, headers=h1)
    client.post("/api/cart", json={"product_id": 2, "quantity": 1}, headers=h2)
    assert client.post("/api/orders", json={}, headers=h1).status_code == 201
    assert client.post("/api/orders", json={}, headers=h2).status_code == 409


def test_only_admin_can_add_product_and_manage_orders(client):
    h = auth(client)
    body = {"name": "Banarasi Georgette Saree", "price": 4999, "fabric": "Georgette"}
    assert client.post("/api/products", json=body, headers=h).status_code == 403
    assert client.get("/api/admin/orders", headers=h).status_code == 403
    with app.app_context():
        User.query.filter_by(email="asha@example.com").first().is_admin = True
        db.session.commit()
    assert client.post("/api/products", json=body, headers=h).status_code == 201
    assert client.get("/api/admin/orders", headers=h).status_code == 200
