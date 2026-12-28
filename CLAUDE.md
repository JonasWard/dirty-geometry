# Working in this repo

## Plans

- Clean, concise, readable branch names (`minkowski2`, not `claude/friendly-knuth-u5zqxf`).
- State success and failure criteria.
- Atomic, concise commits: a subject line only, no description body, no attribution trailers.
- Give the expected changed lines per step.

## Schema version in links

- A definition's link starts with the version of the dense vec2 schema it was written with: 12 bits, two characters, then `~`. Never drop it or replace it with a hash.
- Versions are recorded in `packages/vec2-recording/schema/dense/versions.json`, each with its schema in `versions/<n>.json`. Never edit or remove a released one, or reuse its number.
- After changing vec2 operations or number ranges, run `bun run schema`. The version is then 0 (unreleased), which is fine on a branch.
- Before merging to `main`, run `bun run schema:release` once. CI refuses an unreleased schema there.
