# SourceSpec

This repository uses the SourceSpec CLI for deterministic Behavior ↔ Test ↔ Endpoint ↔ Function ↔ Table impact inspection.

The CLI builds and auto-refreshes a local gitignored graph cache at `.sourcespec/cache/graph.json`. No generated YAML catalogs are committed.

## CLI commands

```bash
# List discovered behaviors, endpoints, tables, functions, and tests
~/.sourcespec/bin/sourcespec list

# Inspect blast radius and traceability for any target
~/.sourcespec/bin/sourcespec inspect <behavior|endpoint|function|table|table.column>
```

## Optional runtime bridge for browser BDD

When Playwright/Cucumber tests drive the app over HTTP, record observed `Scenario → Endpoint` requests to `.sourcespec/cache/runtime-edges.json` during `npm run bdd` so `sourcespec inspect` traces browser scenarios directly into server endpoints, functions, and tables.
