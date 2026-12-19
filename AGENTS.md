# TalentPulse Agent Guidance

## Project Boundaries

- React/Vite owns presentation; NestJS owns business APIs and transactions; FastAPI owns AI inference; PostgreSQL is canonical business storage; Qdrant stores derived retrieval data.
- Keep dependencies flowing through existing service/API boundaries. Do not make the frontend call FastAPI directly unless the existing feature already does so.
- Preserve existing Spec Kit files under `specs/`, Kilo configuration under `.kilo/`, skills, and application behavior outside the requested change.

## Before Editing

- Explore the codebase with Graphify first, then verify behavior in the owning service's source and tests.
- Read the relevant `.kilo/rules/*.md` and matching `.kilo/skills/` or `.agents/skills/` instructions before implementation.
- Keep changes scoped, reversible, and covered by focused tests. Do not overwrite CVs or other important user data without explicit human approval.
- Treat CVs and other personal data as sensitive; do not expose secrets, raw CV content, or provider payloads in logs.

## Validation

- Run the affected service's tests and relevant lint/build checks using commands from that service's package/config.
- Update `.purpose` when a change materially changes a documented component or flow; update `portal.yaml` when adding/changing protected routes.
- Use `paradigm --help` and command-specific help for the installed CLI version. `.paradigm/navigator.yaml` is generated; rebuild indexes with `paradigm reindex` after purpose changes.
- Follow the existing language/framework conventions. Prefer deterministic tests and mock external AI/provider boundaries.
