# Contributing to Exhibition Paper Wall

Contributions of bug fixes, publisher SVG emblems, citation formatters, and architectural texture refinements are welcome.

## Development Workflow

1. Edit modular source files inside `src/styles/`, `src/js/`, or `src/template.html` (avoid editing the generated root `index.html` directly).
2. Rebuild the consolidated entry and sync offline bundles:
   ```bash
   python gallery.py build
   ```
3. Run linting and tests before opening a pull request:
   ```bash
   ruff check gallery.py tests
   pytest -v
   ```
