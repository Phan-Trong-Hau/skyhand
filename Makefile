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

# Opens the page of the running user service.
open:
	@file="$$XDG_RUNTIME_DIR/skyhand/url"; \
	test -r "$$file" || { echo "the skyhand service is not running ($$file is missing)" >&2; exit 1; }; \
	xdg-open "$$(cat "$$file")"
