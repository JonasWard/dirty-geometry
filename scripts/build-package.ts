/**
 * Builds a workspace package for npm. The workspace itself keeps importing the TypeScript source; this writes the
 * package as npm gets it to packages/<name>/dist: compiled modules with their declarations (same paths as `src`, so
 * `@dirty-geometry/vec2/core/vec2` stays `@dirty-geometry/vec2/core/vec2`), a package.json, the README and the licence.
 *
 *   bun scripts/build-package.ts vec2           # build
 *   bun scripts/build-package.ts vec2 --check   # build, then install the packed tarball in a temp folder, import every
 *                                               # module in Node and typecheck a consumer
 *
 * Publish with `npm publish` from packages/<name>/dist.
 */
import { $ } from 'bun';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const repoRoot = path.resolve(import.meta.dir, '..');
const name = process.argv[2];
if (!name) throw new Error('Usage: bun scripts/build-package.ts <package> [--check]');
const packageDir = path.join(repoRoot, 'packages', name);
const dist = path.join(packageDir, 'dist');
const readJson = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
const source = readJson(path.join(packageDir, 'package.json'));
const root = readJson(path.join(repoRoot, 'package.json'));

rmSync(dist, { recursive: true, force: true });
await $`bunx tsc -p tsconfig.build.json`.cwd(packageDir);

// The source imports modules without an extension, which a bundler resolves and Node does not.
const emitted = [...new Bun.Glob('**/*.{js,d.ts}').scanSync(dist)];
for (const file of emitted) {
  const text = readFileSync(path.join(dist, file), 'utf8');
  writeFileSync(path.join(dist, file), text.replace(/(\bfrom\s+|\bimport\()(['"])(\.{1,2}\/[^'"]+)\2/g, '$1$2$3.js$2'));
}

/** `workspace:*` as the version of that package. */
const dependencies = Object.fromEntries(
  Object.entries<string>(source.dependencies ?? {}).map(([dependency, range]) => [
    dependency,
    range.startsWith('workspace:')
      ? `^${readJson(path.join(repoRoot, 'packages', dependency.split('/')[1]!, 'package.json')).version}`
      : range,
  ]),
);
const manifest = {
  name: source.name,
  version: source.version,
  description: source.description,
  license: 'MIT',
  author: root.author,
  homepage: root.author.url,
  repository: { type: 'git', url: `git+${root.repository.url}.git`, directory: `packages/${name}` },
  type: 'module',
  exports: { './package.json': './package.json', './*': { types: './*.d.ts', default: './*.js' } },
  dependencies,
  publishConfig: { access: 'public' },
};
writeFileSync(path.join(dist, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
cpSync(path.join(packageDir, 'README.md'), path.join(dist, 'README.md'));
cpSync(path.join(repoRoot, 'LICENSE'), path.join(dist, 'LICENSE'));
const modules = emitted.filter((file) => file.endsWith('.js')).map((file) => `${source.name}/${file.slice(0, -3)}`);
console.log(`${source.name}@${source.version}: ${modules.length} modules in ${path.relative(repoRoot, dist)}`);

if (process.argv.includes('--check')) {
  const consumer = mkdtempSync(path.join(tmpdir(), 'package-check-'));
  try {
    const tarball = (await $`npm pack --silent --pack-destination ${consumer}`.cwd(dist).text()).trim();
    writeFileSync(path.join(consumer, 'package.json'), '{ "type": "module", "private": true }\n');
    await $`npm install --silent --no-audit --no-fund ${path.join(consumer, tarball)}`.cwd(consumer);
    const imports = modules.map((module, index) => `import * as m${index} from '${module}';`).join('\n');
    writeFileSync(path.join(consumer, 'run.mjs'), `${imports}\n`);
    writeFileSync(path.join(consumer, 'types.ts'), `${imports}\nexport {};\n`);
    await $`node run.mjs`.cwd(consumer);
    const tsc = path.join(repoRoot, 'node_modules/.bin/tsc');
    const compilerOptions = { noEmit: true, strict: true, module: 'nodenext', target: 'es2022', types: [] };
    writeFileSync(path.join(consumer, 'tsconfig.json'), JSON.stringify({ compilerOptions, files: ['types.ts'] }));
    await $`${tsc} -p .`.cwd(consumer);
    console.log(`${tarball}: every module imports in Node and typechecks`);
  } finally {
    rmSync(consumer, { recursive: true, force: true });
  }
}
