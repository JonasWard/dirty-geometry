# @dirty-geometry/vec2-recording

Definitions for [`@dirty-geometry/vec2`](https://github.com/JonasWard/dirty-geometry/tree/main/packages/vec2): geometry as data. It records vec2 calls into a definition, type-checks and evaluates definitions, and packs them into a compact string. It depends on `vec2`, on `@dirty-geometry/fn` for the math, list and random forms, and on `densing` for packing; `vec2` itself imports none of this.

```bash
npm install @dirty-geometry/vec2-recording
```

Import each module by its path: `src/` modules directly (`@dirty-geometry/vec2-recording/evaluate`), the schema under `schema/` (`@dirty-geometry/vec2-recording/schema/typing`).

## Definitions

A definition (version 4) says _how_ values are made, as data: typed **inputs**, user **functions**, and named **cells**, each holding one expression. Cells flagged `output` are the result, each with its declared `type`.

```ts
import type { Definition } from '@dirty-geometry/vec2-recording/definition';
import { evaluate } from '@dirty-geometry/vec2-recording/evaluate';

const definition: Definition = {
  format: 'vec2-definition',
  version: 4,
  inputs: [{ name: 'width', type: 'Coordinate', value: 3 }],
  functions: [
    {
      name: 'at',
      params: [{ name: 'x', type: 'Coordinate' }],
      body: { op: 'Vec2.new', args: { x: { ref: 'x' }, y: 4 } },
    },
  ],
  cells: [
    {
      name: 'line',
      expr: {
        op: 'Line2.new',
        args: { from: { op: 'Vec2.new', args: { x: 0, y: 0 } }, to: { call: 'at', args: { x: { ref: 'width' } } } },
      },
    },
    {
      name: 'end',
      expr: {
        op: 'Vec2.scale',
        self: { op: 'Vec2.new', args: { x: 1, y: 0 } },
        args: { factor: { op: 'Line2.length', self: { ref: 'line' } } },
      },
      type: 'Vec2',
      output: true,
    },
  ],
};
const { outputs, cells } = evaluate(definition, { inputs: { width: 6 } }); // run with a new width
```

- **Expressions** (`src/definition.ts`) nest: an operation (`{ op: 'Vec2.add', self, args }`, args by parameter name, a rest parameter as a list, a left-out optional without a key), a user function call (`{ call, args }`), a name (`{ ref }`: an input, an earlier cell, or a function param), an item or field of a result (`{ of, index }`, `{ of, field }`), the shared forms from `@dirty-geometry/fn` (below), literals, lists, options objects (`{ object }`), stored vec2 values (`{ value: toJson() }`) and numbers by name: `{ number: 'Infinity' }`, and the constants `{ number: 'pi' }`, `{ number: 'tau' }` (a full turn) and `{ number: 'e' }`, which stay exact in links and print as `Math.PI`, `lib.TAU` and `Math.E`. A cell may refer to the inputs and the cells before it; a function body only to its params and the functions before it, so there are no cycles. `src/expr.ts` walks and rebuilds expressions by path.
- **Shared forms** come from [`@dirty-geometry/fn`](../fn/README.md), so a later Vec3 library can use the same ones; vec2 types and packs them.
  - Math: `{ math: '+' | '-' | '*' | '/' | 'pow' | 'min' | 'max' | 'mod', args: [a, b] }` and `{ math: 'neg' | 'abs' | 'sign' | 'round' | 'floor' | 'ceil', args: [x] }`. Numbers are generic: an operand packs as the number type of the slot the math stands in.
  - Trigonometry: `{ math: 'sin' | 'cos' | 'tan' | 'cot' | 'asin' | 'acos' | 'atan' | 'acot', args: [x] }` and `{ math: 'atan2', args: [y, x] }` (radians in (−π, π]). `asin` and `acos` are `null` outside −1…1 (typed `number | null`), so the cell that uses the result fails; `acot` is `π/2 − atan`, in (0, π). Trigonometry types its operands itself: `sin`…`cot` pack theirs as `Radians`, the arc functions and `atan2` as numbers (`Coordinate`).
  - Logarithms: `{ math: 'ln' | 'log2' | 'log10', args: [x] }`, `null` for 0 and below (typed `number | null`). Their operand packs as a number (`Coordinate`), like the arc functions'.
  - Booleans: `{ compare: '<' | '>' | '==', args, slack? }` (`==` within `slack`, default 1e-6), `{ logic: 'and' | 'or' | 'not', args }`, and `{ if, then, else }` (only the chosen branch runs).
  - Lists call a user function by name: `{ list: 'generate', fn, count, initial?, data? }` calls `fn(index, previous, count, data)` (`previous` is `initial`, or `null`, at index 0; at most 10 000 items); `{ list: 'map' | 'filter' | 'sort', fn, items, data? }` calls `fn(item, index, data)` (`filter` wants a boolean, `sort` a number key, ascending and stable). `{ list: 'slice', items, start, end? }`, `{ list: 'length', items }` and `{ list: 'at', items, index }` (negative from the end) take no function. A function may declare fewer params than it gets. `data` is how a callback reads an input or a cell while staying pure; it packs under the callback's param type, so that type must be packable (a number, a vec2 value or a list of them; not an object shape yet).
  - Random, seeded and stateless (the same seed and index always give the same value): `{ random: 'white', seed, index }`, `{ random: 'jittered', seed, index, count }` (one value per slot of `count`) and `{ random: 'smooth', seed, t, scale? }` (value noise, continuous in `t`). All are in `[0, 1)`.
  - In code they print as calls on `lib` (`import * as lib from '@dirty-geometry/fn/lib'`): `lib.max(a, b)`, `lib.smallerThan(a, b)`, `lib.ifElse(c, a, b)`, `lib.map(points, onCircle, data)`, `lib.white(seed, i)`. The printed code runs, and the playground reads it back. `lib` is a reserved name.
- **Types** (`schema/typing.ts`): `checkDefinition` gives every input and cell its type and lists the problems (names, scope, unknown operations, missing or misfitting arguments) with their path. Numbers are one family: every number type fits every other, and the type of a slot only decides how a literal there is packed. A literal's type is itself (`0.1` fits `AnglePrecisions`), and a result that may be `null` fits the non-null slot.
- **Evaluation** (`src/evaluate.ts`) runs the cells in order on real values. A failing cell keeps its error, the cells using it fail with "depends on …", and the others still run; given the previous run, unchanged cells are reused.
- **Recording** (`src/recorder.ts`) still writes version 3 (the calls in recording order, `src/v3.ts`), and `fromV3` (`src/migrate.ts`) turns that into cells: a node used once is written into its user, every other node becomes a cell. `rec.lib` wraps the classes in Proxies, so a constructor records `Vec2.new` and a member call or field read `Class.member`; callbacks, generators, `toJson` / `serialise` (`schema/policy.ts`) and results that are not vec2 values run unrecorded with a warning, or throw with `createRecorder({ strict: true })`. Numbers returned by operations come back as `Scalar`s that remember their node; arithmetic on them gives plain literals, and loops and branches run once while recording. `replay.ts` (`evaluateDefinition`) runs version 3 definitions directly.
- **Schema.** The schema is only needed for packing and for the playground's editors. `bun run schema` extracts it with the compiler API into the committed `schema/vec2.schema.json` (version 2), `schema/vec2.dense.json` and `schema/bindings.ts` (the class and helper tables). `numbers` lists the semantic number types of `core/numbers.ts` (`Coordinate`, `Length`, `Radians`, `Parameter`, `Integer`, `Index`, `Tolerance`) with the ranges they can be packed with; a range name is its own definition (`±100@0.01`, `0..255`). `Coordinate` (always signed, `±1` … `±10000`) and `Length` (never negative, `0..1` … `0..10000`) each cross five spans with the precisions 1, 0.1, 0.01, 0.001 and 0.0001 (25 ranges, the first the default), and a refinement (`Index`: `{ "extends": "Integer", "min": 0 }`) clamps its parent's ranges. `types` holds named shapes, including each class's JSON type (`Line2Json`: `{ "from": "Vec2Json", "to": "Vec2Json" }`, without the `type` tag, which its name implies) and `MathJson`, the union of them all. `modules` nests the folders, with classes and helpers directly in their folder (no file level; a name used twice in a folder fails generation); a class has `new` and `members` (`static: true`, a read `value`, `null` when it cannot be recorded, and `toJson` returning its JSON type). Static values (constants) and private members (`private`, `protected`, `#x`, `_x`) are not listed, and a name may not be both a static and an instance member. Types are compact: a name, `[T]`, `{ enum }`, `{ or }`, `{ tuple }`, `{ record }`, or an object written as its fields; a parameter is its type unless flagged `{ type, optional }` / `{ type, rest }`. Parameters and JSON fields may not use a bare `number`: `bun run schema` fails until it has a semantic type. `schema/schema.ts` reads the schema into `operations` (id, schema path, owner, parameters and result type) and `classJson`; `bindings.ts` also re-exports the classes, helpers and number types by name, with `value(json)`, for printed code. `bun run schema:check` and a test fail when the files are stale.
- **Operations are class members or helpers.** In `operations/`, public operations are static methods (`ConstrainedDelaunay.triangulate`); a loose exported function must live in a `helpers/` folder, or `bun run schema` fails.
- **Packing** (`schema/dense/definition.ts`, `vec2.dense.json` from `scripts/vec2-dense-schema.ts`). Expressions are packed by type: each type has a union of what may stand where a value of it is expected — a name (`input`, `cell`, `param`, as an index), a function call, an item or field, a stored value, the shared forms that fit (math and random for numbers, comparisons and logic for booleans, `generate` / `map` / `filter` / `sort` / `slice` for lists, `if` and `at` everywhere), the literal shapes the type allows, and every operation whose result fits (keyed by operation id, `Vec2.add`). Each variant is an object template (densing 0.5), so the unions share them: an operation's arguments are written once, as a template named after its signature (`(self: Vec2, other: Vec2)`). A cell is packed under its own type (`Any`, keyed by type name), so only well-typed expressions pack, and an operation costs only the bits of the operations that fit where it stands. Numbers snap onto the active range of their number type; `numberLiterals` lists them by type, for choosing ranges. The schema is used as generated, without densing's `schemaFromJson`; tests check that `schemaFromJson` accepts it. A packed definition starts with the version of its schema (see below). The plate packs to 231 characters (its version 3 recording, with 16 evaluated rim points, took 385).
- **Schema versions.** A packed definition is `<version>~<payload>`: the version of the dense schema in 12 bits (two characters), readable before any schema is chosen. `schema/dense/versions.json` lists the released versions with a hash of each schema (number ranges included), and `versions/<n>.json` keeps the schema itself; neither is ever changed or removed.
  - `bun run schema` sets `current` to the released version the schema matches, or 0 while it is unreleased. A definition written with version 0 is only read by a build that is unreleased too, and may be misread once the schema changes again.
  - `bun run schema:release` gives a changed schema the next version. CI requires it on `main` (`bun run schema:check --released <ref>`). When two branches release the same number, `versions.json` conflicts: take it and `versions/<n>.json` from `main`, then release again.
  - `decodeDefinition` reads older versions after `await loadSchemasFor(encoded)`, which loads their schemas on demand. An operation that no longer exists fails by name.
  - Input values (`encodeInputValues`) do not say their version: pass the one `decodeDefinition` returned.
  - Definitions packed before versions have no `~` and start with a 32-bit stamp instead, a hash of the schema. `versions.json` keeps the stamps of versions 1 (before the math constants) and 2, so they are still read.
- **Version 3 definitions** (the format before cells, not a schema version) decode with a frozen copy of their schema and operation ids (`schema/dense/v3/`), then go through `fromV3`. The playground no longer opens links that old.
- **Inspection.** `/lab/vec2/playground/` edits definitions as cells, as nodes (Grasshopper style, functions as clusters) or as code; `/lab/vec2/definitions/` shows the recorded plate (`examples/definitions/plate.ts`) and its graph.
