"""Tulsi Saree - cloud-based saree business application (Flask REST API + storefront)."""
import os
import uuid
from datetime import datetime, timedelta, timezone
from functools import wraps

import jwt
from flask import Flask, jsonify, request, send_from_directory
from flask_sqlalchemy import SQLAlchemy
from werkzeug.security import check_password_hash, generate_password_hash

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
FRONTEND_DIR = os.path.join(BASE_DIR, "frontend")
UPLOAD_DIR = os.path.join(FRONTEND_DIR, "uploads")

app = Flask(__name__, static_folder=FRONTEND_DIR, static_url_path="")
app.config["SQLALCHEMY_DATABASE_URI"] = os.getenv(
    "DATABASE_URL", "sqlite:///" + os.path.join(BASE_DIR, "tulsi_saree.db"))
app.config["SECRET_KEY"] = os.getenv("SECRET_KEY", "tulsi-saree-local-secret-key-change-in-production")
app.config["S3_BUCKET"] = os.getenv("S3_BUCKET", "")
app.config["IMAGE_BASE_URL"] = os.getenv("IMAGE_BASE_URL", "")  # e.g. CloudFront domain
app.config["MAX_CONTENT_LENGTH"] = 5 * 1024 * 1024
db = SQLAlchemy(app)

ORDER_STATUSES = ["PLACED", "CONFIRMED", "SHIPPED", "DELIVERED", "CANCELLED"]
ALLOWED_IMAGES = {"png", "jpg", "jpeg", "webp", "svg"}


# ---------------------------- Models ----------------------------
class User(db.Model):
    __tablename__ = "users"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    email = db.Column(db.String(120), unique=True, nullable=False)
    password_hash = db.Column(db.String(255), nullable=False)
    is_admin = db.Column(db.Boolean, default=False)


class Product(db.Model):
    __tablename__ = "products"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(150), nullable=False)
    description = db.Column(db.Text, default="")
    price = db.Column(db.Numeric(10, 2), nullable=False)
    stock = db.Column(db.Integer, default=0)
    fabric = db.Column(db.String(40), index=True)      # Silk, Cotton, Georgette, Chiffon...
    weave = db.Column(db.String(60), index=True)       # Kanchipuram, Banarasi, Chettinad...
    occasion = db.Column(db.String(40), index=True)    # Wedding, Festive, Party, Daily wear
    colour = db.Column(db.String(30), index=True)
    blouse_included = db.Column(db.Boolean, default=True)
    image_url = db.Column(db.String(300), default="")

    def to_dict(self):
        return {"id": self.id, "name": self.name, "description": self.description,
                "price": float(self.price), "stock": self.stock, "fabric": self.fabric,
                "weave": self.weave, "occasion": self.occasion, "colour": self.colour,
                "blouse_included": self.blouse_included, "image_url": self.image_url}


class CartItem(db.Model):
    __tablename__ = "cart_items"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    product_id = db.Column(db.Integer, db.ForeignKey("products.id"), nullable=False)
    quantity = db.Column(db.Integer, default=1)
    product = db.relationship("Product")


class Order(db.Model):
    __tablename__ = "orders"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    total = db.Column(db.Numeric(10, 2), nullable=False)
    status = db.Column(db.String(20), default="PLACED")
    payment_method = db.Column(db.String(30), default="Cash on Delivery")
    shipping_name = db.Column(db.String(100), default="")
    shipping_phone = db.Column(db.String(20), default="")
    shipping_address = db.Column(db.Text, default="")
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))
    items = db.relationship("OrderItem", backref="order")
    user = db.relationship("User")

    def to_dict(self):
        return {"id": self.id, "total": float(self.total), "status": self.status,
                "payment_method": self.payment_method, "shipping_name": self.shipping_name,
                "shipping_phone": self.shipping_phone, "shipping_address": self.shipping_address,
                "created_at": self.created_at.isoformat(), "customer": self.user.name,
                "items": [{"product_id": it.product_id, "name": it.product.name,
                           "image_url": it.product.image_url, "quantity": it.quantity,
                           "unit_price": float(it.unit_price)} for it in self.items]}


class OrderItem(db.Model):
    __tablename__ = "order_items"
    id = db.Column(db.Integer, primary_key=True)
    order_id = db.Column(db.Integer, db.ForeignKey("orders.id"), nullable=False)
    product_id = db.Column(db.Integer, db.ForeignKey("products.id"), nullable=False)
    quantity = db.Column(db.Integer, nullable=False)
    unit_price = db.Column(db.Numeric(10, 2), nullable=False)
    product = db.relationship("Product")


# --------------------------- Catalogue data ---------------------------
CATALOGUE = [
    ("Kanchipuram Pure Silk Saree – Temple Border", "Handwoven pure mulberry silk with a contrast temple border and rich zari pallu. A timeless choice for weddings.", 18500, 2, "Silk", "Kanchipuram", "Wedding", "Maroon", "kanchipuram-maroon.svg"),
    ("Kanchipuram Silk Saree – Mango Butta", "Korvai-woven silk with traditional mango butta motifs across the body and a gold zari border.", 16900, 1, "Silk", "Kanchipuram", "Wedding", "Green", "kanchipuram-green.svg"),
    ("Banarasi Katan Silk Saree", "Katan silk from Varanasi with intricate floral jaal and a heavy brocade pallu.", 14200, 3, "Silk", "Banarasi", "Wedding", "Red", "banarasi-red.svg"),
    ("Mysore Crepe Silk Saree", "Lightweight crepe silk with a subtle gold border, comfortable for long festive days.", 8900, 4, "Silk", "Mysore", "Festive", "Royal Blue", "mysore-blue.svg"),
    ("Soft Silk Saree – Rose Gold", "Soft silk with rose-gold zari checks and a contrast border; easy to drape and maintain.", 6400, 6, "Silk", "Kanchipuram", "Festive", "Pink", "softsilk-pink.svg"),
    ("Tussar Silk Saree – Hand Block", "Natural tussar silk with hand-block printed motifs and a woven border.", 7200, 3, "Silk", "Tussar", "Festive", "Beige", "tussar-beige.svg"),
    ("Chettinad Cotton Saree – Checks", "Breathable Chettinad cotton with classic checks and a thread-woven border.", 1450, 12, "Cotton", "Chettinad", "Daily wear", "Mustard", "chettinad-mustard.svg"),
    ("Pochampally Ikat Cotton Saree", "Tie-and-dye ikat from Pochampally with geometric patterns across the body.", 2950, 7, "Cotton", "Pochampally", "Daily wear", "Indigo", "pochampally-indigo.svg"),
    ("Chanderi Silk-Cotton Saree", "Sheer Chanderi with gold buttis and a delicate zari border, ideal for office and functions.", 3800, 5, "Silk Cotton", "Chanderi", "Party", "Peach", "chanderi-peach.svg"),
    ("Kota Doria Cotton Saree", "Light, airy Kota Doria weave with a woven border, perfect for summer.", 1950, 9, "Cotton", "Kota Doria", "Daily wear", "Yellow", "kota-yellow.svg"),
    ("Georgette Saree – Sequin Work", "Flowing georgette with fine sequin work and a scalloped border for evening events.", 4600, 6, "Georgette", "Embroidered", "Party", "Black", "georgette-black.svg"),
    ("Chiffon Saree – Floral Print", "Soft chiffon with an elegant floral print and satin piping.", 2400, 8, "Chiffon", "Printed", "Party", "Lavender", "chiffon-lavender.svg"),
]


def seed_data():
    if Product.query.first() is None:
        for name, desc, price, stock, fabric, weave, occasion, colour, img in CATALOGUE:
            db.session.add(Product(name=name, description=desc, price=price, stock=stock,
                                   fabric=fabric, weave=weave, occasion=occasion,
                                   colour=colour, image_url=f"/images/sarees/{img}"))
    admin_email = os.getenv("ADMIN_EMAIL", "admin@tulsisaree.in").lower()
    if User.query.filter_by(email=admin_email).first() is None:
        db.session.add(User(name="Tulsi Saree Admin", email=admin_email, is_admin=True,
                            password_hash=generate_password_hash(
                                os.getenv("ADMIN_PASSWORD", "TulsiAdmin@2026"))))
    db.session.commit()


with app.app_context():
    db.create_all()
    seed_data()


# ------------------------ Authentication ------------------------
def token_required(admin=False):
    def decorator(f):
        @wraps(f)
        def wrapper(*args, **kwargs):
            header = request.headers.get("Authorization", "")
            if not header.startswith("Bearer "):
                return jsonify(error="Please sign in to continue"), 401
            try:
                data = jwt.decode(header[7:], app.config["SECRET_KEY"], algorithms=["HS256"])
            except jwt.PyJWTError:
                return jsonify(error="Your session has expired. Please sign in again"), 401
            user = db.session.get(User, int(data["sub"]))
            if user is None or (admin and not user.is_admin):
                return jsonify(error="You do not have permission for this action"), 403
            return f(user, *args, **kwargs)
        return wrapper
    return decorator


@app.route("/")
def index():
    return send_from_directory(FRONTEND_DIR, "index.html")


@app.route("/health")
def health():
    return jsonify(status="ok")


@app.route("/api/register", methods=["POST"])
def register():
    body = request.get_json() or {}
    if not body.get("email") or not body.get("password") or not body.get("name"):
        return jsonify(error="Name, email and password are required"), 400
    if len(body["password"]) < 8:
        return jsonify(error="Password must be at least 8 characters"), 400
    if User.query.filter_by(email=body["email"].strip().lower()).first():
        return jsonify(error="This email is already registered"), 409
    user = User(name=body["name"].strip(), email=body["email"].strip().lower(),
                password_hash=generate_password_hash(body["password"]))
    db.session.add(user)
    db.session.commit()
    return jsonify(id=user.id, email=user.email), 201


@app.route("/api/login", methods=["POST"])
def login():
    body = request.get_json() or {}
    user = User.query.filter_by(email=(body.get("email") or "").strip().lower()).first()
    if not user or not check_password_hash(user.password_hash, body.get("password", "")):
        return jsonify(error="Invalid email or password"), 401
    token = jwt.encode({"sub": str(user.id),
                        "exp": datetime.now(timezone.utc) + timedelta(hours=2)},
                       app.config["SECRET_KEY"], algorithm="HS256")
    return jsonify(token=token, name=user.name, email=user.email, is_admin=user.is_admin)


# --------------------------- Catalogue ---------------------------
@app.route("/api/products")
def list_products():
    query = Product.query
    for field in ("fabric", "weave", "occasion", "colour"):
        if request.args.get(field):
            query = query.filter(getattr(Product, field).ilike(request.args[field]))
    if request.args.get("q"):
        query = query.filter(Product.name.ilike(f"%{request.args['q']}%"))
    if request.args.get("max_price"):
        query = query.filter(Product.price <= float(request.args["max_price"]))
    order = {"price_asc": Product.price.asc(), "price_desc": Product.price.desc()}
    query = query.order_by(order.get(request.args.get("sort"), Product.id))
    return jsonify([p.to_dict() for p in query.all()])


@app.route("/api/filters")
def filters():
    def distinct(col):
        return sorted({v for (v,) in db.session.query(col).distinct() if v})
    return jsonify(fabric=distinct(Product.fabric), weave=distinct(Product.weave),
                   occasion=distinct(Product.occasion), colour=distinct(Product.colour))


@app.route("/api/products/<int:pid>")
def get_product(pid):
    product = db.session.get(Product, pid)
    if product is None:
        return jsonify(error="Saree not found"), 404
    return jsonify(product.to_dict())


@app.route("/api/products", methods=["POST"])
@token_required(admin=True)
def create_product(user):
    body = request.get_json() or {}
    if not body.get("name") or body.get("price") in (None, ""):
        return jsonify(error="Name and price are required"), 400
    product = Product(name=body["name"], description=body.get("description", ""),
                      price=body["price"], stock=int(body.get("stock") or 0),
                      fabric=body.get("fabric"), weave=body.get("weave"),
                      occasion=body.get("occasion"), colour=body.get("colour"),
                      blouse_included=bool(body.get("blouse_included", True)),
                      image_url=body.get("image_url", ""))
    db.session.add(product)
    db.session.commit()
    return jsonify(product.to_dict()), 201


@app.route("/api/products/<int:pid>", methods=["PATCH"])
@token_required(admin=True)
def update_product(user, pid):
    product = db.session.get(Product, pid)
    if product is None:
        return jsonify(error="Saree not found"), 404
    body = request.get_json() or {}
    if "price" in body:
        product.price = body["price"]
    if "stock" in body:
        product.stock = max(0, int(body["stock"]))
    db.session.commit()
    return jsonify(product.to_dict())


@app.route("/api/products/upload-url", methods=["POST"])
@token_required(admin=True)
def upload_url(user):
    import boto3  # imported here so local runs do not need AWS
    key = f"sarees/{datetime.now(timezone.utc):%Y%m%d%H%M%S}-{request.json['filename']}"
    url = boto3.client("s3").generate_presigned_url(
        "put_object", Params={"Bucket": app.config["S3_BUCKET"], "Key": key}, ExpiresIn=300)
    return jsonify(upload_url=url, key=key)


@app.route("/api/products/image", methods=["POST"])
@token_required(admin=True)
def upload_image(user):
    """Stores a saree image in S3 when configured, otherwise on the server's disk."""
    file = request.files.get("image")
    if file is None or "." not in file.filename:
        return jsonify(error="Please choose an image file"), 400
    ext = file.filename.rsplit(".", 1)[1].lower()
    if ext not in ALLOWED_IMAGES:
        return jsonify(error="Allowed formats: PNG, JPG, WEBP, SVG"), 400
    name = f"{uuid.uuid4().hex}.{ext}"
    if app.config["S3_BUCKET"]:
        import boto3
        boto3.client("s3").upload_fileobj(file, app.config["S3_BUCKET"], f"sarees/{name}",
                                          ExtraArgs={"ContentType": file.mimetype})
        return jsonify(image_url=f"{app.config['IMAGE_BASE_URL']}/sarees/{name}"), 201
    os.makedirs(UPLOAD_DIR, exist_ok=True)
    file.save(os.path.join(UPLOAD_DIR, name))
    return jsonify(image_url=f"/uploads/{name}"), 201


# ------------------------------ Cart ------------------------------
@app.route("/api/cart")
@token_required()
def view_cart(user):
    items = CartItem.query.filter_by(user_id=user.id).all()
    lines = [{"id": i.id, "product": i.product.to_dict(), "quantity": i.quantity} for i in items]
    total = sum(float(i.product.price) * i.quantity for i in items)
    return jsonify(items=lines, total=round(total, 2))


@app.route("/api/cart", methods=["POST"])
@token_required()
def add_to_cart(user):
    body = request.get_json() or {}
    try:
        product = db.session.get(Product, int(body.get("product_id")))
        qty = int(body.get("quantity", 1))
    except (TypeError, ValueError):
        return jsonify(error="Invalid saree or quantity"), 400
    if product is None or qty < 1:
        return jsonify(error="Invalid saree or quantity"), 400
    item = CartItem.query.filter_by(user_id=user.id, product_id=product.id).first()
    if (item.quantity if item else 0) + qty > product.stock:
        return jsonify(error=f"Only {product.stock} piece(s) available"), 409
    if item:
        item.quantity += qty
    else:
        db.session.add(CartItem(user_id=user.id, product_id=product.id, quantity=qty))
    db.session.commit()
    return jsonify(message="Added to cart"), 201


@app.route("/api/cart/<int:item_id>", methods=["DELETE"])
@token_required()
def remove_from_cart(user, item_id):
    item = CartItem.query.filter_by(id=item_id, user_id=user.id).first()
    if item is None:
        return jsonify(error="Item not found"), 404
    db.session.delete(item)
    db.session.commit()
    return jsonify(message="Removed")


# ----------------------------- Orders -----------------------------
@app.route("/api/orders", methods=["POST"])
@token_required()
def checkout(user):
    body = request.get_json() or {}
    items = CartItem.query.filter_by(user_id=user.id).all()
    if not items:
        return jsonify(error="Your cart is empty"), 400
    for i in items:
        if i.product.stock < i.quantity:
            return jsonify(error=f"Insufficient stock for {i.product.name}"), 409
    order = Order(user_id=user.id, total=sum(i.product.price * i.quantity for i in items),
                  shipping_name=body.get("name", user.name),
                  shipping_phone=body.get("phone", ""),
                  shipping_address=body.get("address", ""))
    db.session.add(order)
    for i in items:
        i.product.stock -= i.quantity
        order.items.append(OrderItem(product_id=i.product_id, quantity=i.quantity,
                                     unit_price=i.product.price))
        db.session.delete(i)
    db.session.commit()  # single transaction: stock, order and cart change together
    return jsonify(order_id=order.id, total=float(order.total), status=order.status), 201


@app.route("/api/orders")
@token_required()
def order_history(user):
    orders = Order.query.filter_by(user_id=user.id).order_by(Order.id.desc()).all()
    return jsonify([o.to_dict() for o in orders])


@app.route("/api/admin/orders")
@token_required(admin=True)
def all_orders(user):
    return jsonify([o.to_dict() for o in Order.query.order_by(Order.id.desc()).all()])


@app.route("/api/admin/orders/<int:oid>", methods=["PATCH"])
@token_required(admin=True)
def update_order_status(user, oid):
    order = db.session.get(Order, oid)
    status = (request.get_json() or {}).get("status")
    if order is None or status not in ORDER_STATUSES:
        return jsonify(error="Invalid order or status"), 400
    order.status = status
    db.session.commit()
    return jsonify(order.to_dict())


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.getenv("PORT", 5000)))
