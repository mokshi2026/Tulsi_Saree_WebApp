# Tulsi Saree – Cloud-Based Saree Business Application

An online saree store with a customer storefront and a store administration panel.
Built with Python Flask (REST API), Flask-SQLAlchemy, JWT authentication and a
responsive HTML/CSS/JavaScript frontend. Ready for AWS deployment with Docker,
Nginx and a GitHub Actions CI/CD pipeline.

## Features

**Customers**
- Browse the saree catalogue; search by keyword
- Filter by fabric, weave, occasion, colour and maximum price; sort by price
- Saree detail page with specifications and live stock availability
- Register / sign in (passwords stored as salted hashes, JWT sessions)
- Shopping bag, checkout with delivery address, Cash on Delivery
- Order history with status tracking

**Store administrator**
- Dashboard: total orders, revenue, orders to be shipped, low-stock sarees
- Update order status (Placed → Confirmed → Shipped → Delivered / Cancelled)
- Edit price and stock of each saree
- Add new sarees with image upload (stored locally, or in Amazon S3 when configured)

**Data integrity**
- Stock check, stock reduction, order creation and cart clearing happen in one
  database transaction, so a single-piece handloom saree is never sold twice.

## Run on your computer

Requires **Python 3.10 or newer**.

**Windows:** double-click `run.bat`

**macOS / Linux:**
```bash
./run.sh
```

Or manually:
```bash
python -m venv .venv
# Windows: .venv\Scripts\activate      macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
python app.py
```

Open **http://localhost:5000** in your browser.

On first start the database (`tulsi_saree.db`) is created with the saree
catalogue and a store administrator account:

| Role  | Email               | Password          |
|-------|---------------------|-------------------|
| Admin | admin@tulsisaree.in | TulsiAdmin@2026   |

Customers create their own accounts using **Sign in → Create an account**.
The admin password can be changed with the `ADMIN_EMAIL` / `ADMIN_PASSWORD`
environment variables before the first start (see `.env.example`).

To start again with a fresh catalogue, stop the app and delete `tulsi_saree.db`.

## Run the tests
```bash
pytest -q
```

## Run with Docker (app + PostgreSQL)
```bash
docker compose up --build
```
Then open http://localhost:5000.

## Project structure
```
tulsi-saree/
  app.py                    Flask application: models, REST API, serves the storefront
  test_app.py               pytest unit tests
  requirements.txt          packages for running locally
  requirements-prod.txt     adds PostgreSQL driver and boto3 (S3)
  Dockerfile                container image
  docker-compose.yml        local app + PostgreSQL
  .env.example              configuration variables
  frontend/
    index.html              storefront shell
    css/styles.css          styles
    js/app.js               single-page application (catalogue, cart, checkout, admin)
    images/                 logo and saree images
  nginx/tulsisaree.conf     Nginx reverse proxy
  deploy/tulsisaree.service systemd service for EC2
  .github/workflows/deploy.yml  CI/CD: test → build → push to ECR → rolling deploy
```

## REST API

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| GET | /health | Public | Load balancer health check |
| POST | /api/register | Public | Register a customer |
| POST | /api/login | Public | Sign in, returns a JWT |
| GET | /api/products | Public | List sarees (`q`, `fabric`, `weave`, `occasion`, `colour`, `max_price`, `sort`) |
| GET | /api/filters | Public | Available filter values |
| GET | /api/products/{id} | Public | Saree details |
| POST | /api/products | Admin | Add a saree |
| PATCH | /api/products/{id} | Admin | Update price / stock |
| POST | /api/products/image | Admin | Upload a saree image |
| POST | /api/products/upload-url | Admin | Pre-signed S3 upload URL |
| GET / POST | /api/cart | Customer | View cart / add to cart |
| DELETE | /api/cart/{id} | Customer | Remove from cart |
| POST | /api/orders | Customer | Checkout |
| GET | /api/orders | Customer | Order history |
| GET | /api/admin/orders | Admin | All orders |
| PATCH | /api/admin/orders/{id} | Admin | Update order status |

## AWS deployment (summary)

1. Create the VPC, RDS PostgreSQL, S3 bucket, ECR repository and Auto Scaling
   group as described in the project report.
2. Store `DATABASE_URL`, `SECRET_KEY`, `S3_BUCKET` and `IMAGE_BASE_URL` in
   AWS Secrets Manager.
3. Add the `AWS_DEPLOY_ROLE_ARN` secret to the GitHub repository.
4. Push to `main` – GitHub Actions runs the tests, builds the image, pushes it to
   ECR and performs a rolling deployment.

## Render deployment

Use `pip install -r requirements-prod.txt` as the build command and
`gunicorn app:app` as the start command. Gunicorn is also included in
`requirements.txt`, so the default Render install command can find it.
