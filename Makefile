.PHONY: setup dev build test lint run doctor open

setup:
	./scripts/setup.sh

# Rebuilds the page on change (reload the tab); restart for Python changes.
dev: build
	(cd web && exec node_modules/.bin/vite build --watch) & pid=$$!; \
	trap 'kill $$pid' EXIT; uv run skyhand

build:
	cd web && npm run build

test:
	uv run pytest -q
	cd web && npm test

lint:
	uv run ruff check
	uv run ruff format --check
	cd web && npx --no-install tsc --noEmit

run:
	uv run skyhand

doctor:
	uv run python scripts/doctor.py

# Opens the page of the running user service, which may still be starting. The
# browser gets a file's path, as the URL holds the token and argv is public.
OPEN_WAIT = 10
open:
	@file="$${XDG_RUNTIME_DIR:?is not set}/skyhand/open.html"; \
	tries=$$(($(OPEN_WAIT) * 5)); \
	until test -s "$$file"; do \
		test $$tries -gt 0 || { echo "the skyhand service is not running ($$file is missing)" >&2; exit 1; }; \
		tries=$$((tries - 1)); sleep 0.2; \
	done; \
	xdg-open "$$file"
