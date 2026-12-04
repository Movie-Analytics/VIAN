REDIS_URL ?= redis://localhost:6379/0

.PHONY: install dev celery api web

install:
	uv sync --python 3.12

dev:
	$(MAKE) -j3 celery api web

celery:
	uv run celery -b $(REDIS_URL) --result-backend $(REDIS_URL) -A tasks worker

api:
	uv run fastapi run main.py

web:
	cd .. && npm run web
