FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt requirements-prod.txt ./
RUN pip install --no-cache-dir -r requirements-prod.txt
COPY . .
RUN useradd --create-home appuser && chown -R appuser /app
USER appuser
EXPOSE 5000
CMD ["gunicorn", "--preload", "-w", "3", "-b", "0.0.0.0:5000", "app:app"]
