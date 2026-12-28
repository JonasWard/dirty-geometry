/**
 * Builds a workspace package for npm. The workspace itself keeps importing the TypeScript source; this writes the
 * package as npm gets it to packages/<name>/dist: compiled modules with their declarations, a package.json, the README
 * and the licence. Import paths stay what they are in the workspace (`@dirty-geometry/vec2/core/vec2`).
 *
 *   bun scripts/build-package.ts vec2           # build
 *   bun scripts/build-package.ts vec2 --check   # build it and the workspace packages it depends on, install the packed
 *                                               # tarballs in a temp folder, import every module in Node and typecheck
 *                                               # a consumer
 *
 * Publish with `npm publish` from packages/<name>/dist, a package's workspace dependencies first.
 */
import { $ } from 'bun';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const repoRoot = path.resolve(import.meta.dir, '..');
const SCOPE = '@dirty-geometry/';
const readJson = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
const root = readJson(path.join(repoRoot, 'package.json'));
const sourceManifest = (name: string) => readJson(path.join(repoRoot, 'packages', name, 'package.json'));

/** The workspace packages `name` depends on, by folder name. */
const workspaceDependencies = (name: string): string[] =>
  Object.entries<string>(sourceManifest(name).dependencies ?? {})
    .filter(([, range]) => range.startsWith('workspace:'))
    .map(([dependency]) => dependency.slice(SCOPE.length));

/** Builds packages/<name>/dist and returns the import specifier of every module in it. */
async function build(name: string): Promise<{ dist: string; modules: string[] }> {
  const packageDir = path.join(repoRoot, 'packages', name);
  const dist = path.join(packageDir, 'dist');
  const source = sourceManifest(name);
  rmSync(dist, { recursive: true, force: true });
  await $`bunx tsc -p tsconfig.build.json`.cwd(packageDir);

  // A package with a schema folder is compiled from its root, to dist/src and dist/schema; any other from src to dist.
  const nested = existsSync(path.join(dist, 'src'));
  // Node imports JSON only with an import attribute, which not every bundler reads: each JSON file an emitted module
  // imports also becomes a module, `x.json.js`.
  for (const file of new Bun.Glob('**/*.json').scanSync(dist)) {
    writeFileSync(path.join(dist, `${file}.js`), `export default ${readFileSync(path.join(dist, file), 'utf8')}`);
  }
  // The source imports modules without an extension, which a bundler resolves and Node does not.
  const emitted = [...new Bun.Glob('**/*.{js,d.ts}').scanSync(dist)].filter((file) => !file.endsWith('.json.js'));
  for (const file of emitted) {
    const text = readFileSync(path.join(dist, file), 'utf8');
    writeFileSync(
      path.join(dist, file),
      text.replace(/(\bfrom\s+|\bimport\()(['"])(\.{1,2}\/[^'"]+)\2/g, '$1$2$3.js$2'),
    );
  }
  // Generated JSON nothing in the package imports (the operation docs) is still part of its API.
  if (nested) {
    for (const file of new Bun.Glob('*.json').scanSync(path.join(packageDir, 'schema')))
      cpSync(path.join(packageDir, 'schema', file), path.join(dist, 'schema', file));
  }

  const entry = (folder: string) => ({ types: `./${folder}*.d.ts`, default: `./${folder}*.js` });
  const manifest = {
    name: source.name,
    version: source.version,
    description: source.description,
    license: 'MIT',
    author: root.author,
    homepage: root.author.url,
    repository: { type: 'git', url: `git+${root.repository.url}.git`, directory: `packages/${name}` },
    type: 'module',
    exports: {
      './package.json': './package.json',
      ...(nested ? { './schema/*.json': './schema/*.json', './schema/*': entry('schema/') } : {}),
      './*': entry(nested ? 'src/' : ''),
    },
    // `workspace:*` as the version of that package.
    dependencies: Object.fromEntries(
      Object.entries<string>(source.dependencies ?? {}).map(([dependency, range]) => [
        dependency,
        range.startsWith('workspace:') ? `^${sourceManifest(dependency.slice(SCOPE.length)).version}` : range,
      ]),
    ),
    publishConfig: { access: 'public' },
  };
  writeFileSync(path.join(dist, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  cpSync(path.join(packageDir, 'README.md'), path.join(dist, 'README.md'));
  cpSync(path.join(repoRoot, 'LICENSE'), path.join(dist, 'LICENSE'));
  const modules = emitted
    .filter((file) => file.endsWith('.js'))
    .map((file) => `${source.name}/${file.slice(0, -3).replace(/^src\//, '')}`);
  console.log(`${source.name}@${source.version}: ${modules.length} modules in ${path.relative(repoRoot, dist)}`);
  return { dist, modules };
}

/** Installs the package's tarball (and those of its workspace dependencies) and uses every module of it. */
async function check(name: string, modules: string[]) {
  const consumer = mkdtempSync(path.join(tmpdir(), 'package-check-'));
  try {
    const names = new Set([name]);
    for (const each of names) for (const dependency of workspaceDependencies(each)) names.add(dependency);
    const tarballs: string[] = [];
    for (const each of names) {
      const dist = each === name ? path.join(repoRoot, 'packages', name, 'dist') : (await build(each)).dist;
      const tarball = (await $`npm pack --silent --pack-destination ${consumer}`.cwd(dist).text()).trim();
      tarballs.push(path.join(consumer, tarball));
    }
    writeFileSync(path.join(consumer, 'package.json'), '{ "type": "module", "private": true }\n');
    await $`npm install --silent --no-audit --no-fund ${tarballs}`.cwd(consumer);
    const imports = modules.map((module, index) => `import * as m${index} from '${module}';`).join('\n');
    writeFileSync(path.join(consumer, 'run.mjs'), `${imports}\n`);
    writeFileSync(path.join(consumer, 'types.ts'), `${imports}\nexport {};\n`);
    await $`node run.mjs`.cwd(consumer);
    const compilerOptions = { noEmit: true, strict: true, module: 'nodenext', target: 'es2022', types: [] };
    writeFileSync(path.join(consumer, 'tsconfig.json'), JSON.stringify({ compilerOptions, files: ['types.ts'] }));
    const tsc = await $`${path.join(repoRoot, 'node_modules/.bin/tsc')} -p .`.cwd(consumer).nothrow().text();
    // Only this repository's packages are judged: a dependency's own declarations may not resolve under nodenext.
    const errors = tsc.split('\n').filter((line) => /^(types\.ts|node_modules\/@dirty-geometry\/)/.test(line));
    if (errors.length > 0) throw new Error(`${name} does not typecheck from its tarball:\n${errors.join('\n')}`);
    console.log(`${name}: every module imports in Node and typechecks from the packed tarball`);
  } finally {
    rmSync(consumer, { recursive: true, force: true });
  }
}

const name = process.argv[2];
if (!name) throw new Error('Usage: bun scripts/build-package.ts <package> [--check]');
const { modules } = await build(name);
if (process.argv.includes('--check')) await check(name, modules);
