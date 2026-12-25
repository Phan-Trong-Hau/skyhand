.PHONY: setup dev web build test lint run doctor open app package check-package

setup:
	./scripts/setup.sh

# Rebuilds the page on change (reload the tab); restart for Python changes.
dev: web
	(cd web && exec node_modules/.bin/vite build --watch) & pid=$$!; \
	trap 'kill $$pid' EXIT; uv run skyhand

web:
	cd web && npm run build

build: web web/node_modules desktop/node_modules site/node_modules
	cd desktop && npm run build
	cd site && npm run build

%/node_modules: %/package-lock.json
	cd $* && npm ci
	touch $@

# The site's demo is made of web/'s components.
test: web/node_modules desktop/node_modules site/node_modules
	uv run pytest -q
	cd web && npm test
	cd desktop && npm test
	cd site && npm test

lint: web/node_modules desktop/node_modules site/node_modules
	uv run ruff check
	uv run ruff format --check
	cd web && npx --no-install tsc --noEmit
	cd desktop && npm run lint
	cd site && npx --no-install tsc --noEmit

run:
	uv run skyhand

# The desktop app from source.
app: web desktop/node_modules
	cd desktop && npm start

# The .deb and the AppImage, in dist/packages.
ICONS = 16 32 64 128 256 512
package: web desktop/node_modules
	rm -rf dist/sidecar dist/icons dist/packages
	uv run --group package pyinstaller --noconfirm --clean --log-level WARN \
		--distpath dist/sidecar --workpath build/pyinstaller packaging/skyhand.spec
	mkdir -p dist/icons
	for size in $(ICONS); do \
		cp assets/logo/skyhand-$$size.png dist/icons/$${size}x$$size.png || exit 1; \
	done
	cd desktop && npm run build && npm run package
	$(MAKE) check-package

# Runs the packaged server for a moment, without control of the desktop. Where there
# is no /dev/uinput: make package CHECK_FLAGS=--without-input
check-package: desktop/node_modules
	uv run --group package python packaging/check.py $(CHECK_FLAGS) dist/packages

doctor:
	uv run python scripts/doctor.py

# Opens the page of the running user service, which may still be starting. The
# browser gets a file's path, as the URL holds the token and argv is public.
OPEN_WAIT = 10
open:
	@file="$${XDG_RUNTIME_DIR:?is not set}/skyhand/open.html"; \
	tries=$$(($(OPEN_WAIT) * 5)); \
	until test -s "$$file"; do \
		test $$tries -gt 0 || { echo "the Skyhand service is not running ($$file is missing)" >&2; exit 1; }; \
		tries=$$((tries - 1)); sleep 0.2; \
	done; \
	xdg-open "$$file"
