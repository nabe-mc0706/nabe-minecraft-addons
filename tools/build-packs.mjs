import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { transform } from 'sucrase';
import ts from 'typescript';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const projects = [
  { slug: 'stacked-frames', config: 'tsconfig.frames.json', standalone: [] },
  // This module also exposes the classic receiver effect picker to script callers.
  { slug: 'redstone-cctv', config: 'tsconfig.cctv.json', standalone: ['receiver/effects.js'] },
];
const mode = process.argv[2] ?? '--release';
if (process.argv.length > 3 || !['--release', '--dev', '--check', '--typecheck'].includes(mode)) {
  throw new Error('Expected --release, --dev, --check or --typecheck');
}

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function scriptsUnder(root, typed = false, dev = false) {
  const result = new Map();
  if (!existsSync(root)) return result;
  if (lstatSync(root).isSymbolicLink()) throw new Error('Symlink in pack sources: ' + root);
  for (const file of readdirSync(root, { recursive: true, withFileTypes: true })) {
    const path = join(file.parentPath, file.name);
    const name = relative(root, path).split(sep).join('/');
    const parts = name.split('/');
    if (parts.some(part => part.startsWith('.'))) continue;
    if (file.isSymbolicLink()) throw new Error('Symlink in pack sources: ' + path);
    if (file.isDirectory()) continue;
    if (!file.isFile()) throw new Error('Expected a regular file: ' + path);
    if (typed && name.endsWith('.d.ts')) continue;
    const allowedName = typed ? /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*\.ts$/ : /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*\.js$/;
    const folders = parts.slice(0, -1);
    if (!allowedName.test(file.name) || folders.some(dir => !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(dir)) ||
        parts.some(part => /(?:^|[-.])(tests?|fixtures?|spec)(?:[-.]|$)/.test(part)) ||
        (!dev && parts.some(part => /(?:^|[-.])(dev|demo)(?:[-.]|$)/.test(part)))) {
      throw new Error('Unexpected script in this pack profile: ' + path);
    }
    result.set(typed ? name.replace(/\.ts$/, '.js') : name, path);
  }
  return result;
}

function checkTypes(project, addon, typed, devScripts) {
  const configFile = join(ROOT, project.config);
  const parsed = ts.getParsedCommandLineOfConfigFile(configFile, {}, {
    ...ts.sys, onUnRecoverableConfigFileDiagnostic(error) { throw new Error(ts.flattenDiagnosticMessageText(error.messageText, '\n')); },
  });
  const generated = new Set([...typed.keys()].map(name => join(addon, 'BP/scripts', name).split(sep).join('/')));
  const isGenerated = file => generated.has(file.split(sep).join('/'));
  const options = { ...parsed.options };
  if (devScripts.size) options.rootDirs = [...options.rootDirs, join(ROOT, 'dev', project.slug, 'BP/scripts')];
  const rootNames = [...parsed.fileNames.filter(file => !isGenerated(file)), ...devScripts.values()];
  const check = (files, compilerOptions) => {
    const host = ts.createCompilerHost(compilerOptions);
    const fileExists = host.fileExists.bind(host);
    // Relative .js imports in existing modules must resolve to their authored .ts twin.
    // rootDirs makes src and BP/scripts two views of the same runtime module tree.
    host.fileExists = file => !isGenerated(file) && fileExists(file);
    const program = ts.createProgram(files, compilerOptions, host);
    const diagnostics = [...parsed.errors, ...ts.getPreEmitDiagnostics(program)];
    if (diagnostics.length) {
      const output = ts.formatDiagnosticsWithColorAndContext(diagnostics, host);
      throw new Error(output);
    }
  };
  check(rootNames, options);
  check(rootNames.filter(file => file.endsWith('.ts')), { ...options, strict: true });
  console.log(project.slug + ': checked ' + rootNames.filter(file => !file.endsWith('.d.ts')).length + ' source modules (TypeScript sources in strict mode)');
}

// esbuild links the real entry and any intentional standalone modules. Only modules
// in this graph are shipped. Separate files retain ordinary comments and line breaks
// used by the catalogue's line-by-line reading notes.
async function prepareScripts(project, workspace) {
  const addon = join(ROOT, 'addons', project.slug);
  const bp = join(addon, 'BP');
  const manifest = readJson(join(bp, 'manifest.json'));
  const external = manifest.dependencies.filter(dep => dep.module_name).map(dep => dep.module_name);
  const config = readJson(join(ROOT, project.config));
  for (const dep of manifest.dependencies.filter(dep => dep.module_name)) {
    const mapped = config.compilerOptions?.paths?.[dep.module_name]?.[0];
    const types = readJson(join(ROOT, mapped ?? 'node_modules/' + dep.module_name, 'package.json'));
    if (types.name !== dep.module_name || types.version !== dep.version) {
      throw new Error(project.slug + ': manifest and installed types differ for ' + dep.module_name);
    }
  }
  const typed = scriptsUnder(join(addon, 'src'), true);
  const overlay = mode === '--dev' ? scriptsUnder(join(ROOT, 'dev', project.slug, 'BP/scripts'), false, true) : new Map();
  checkTypes(project, addon, typed, overlay);
  if (mode === '--typecheck') return;

  const all = scriptsUnder(join(bp, 'scripts'));
  const staged = join(workspace, project.slug);
  const generated = [];
  for (const [name, file] of typed) all.set(name, file);
  for (const [name, file] of overlay) all.set(name, file);
  for (const [name, file] of all) {
    let content = readFileSync(file, 'utf8');
    if (file.endsWith('.ts')) {
      // Type-only erasure preserves source lines and comments for the public reader.
      content = transform(content, { transforms: ['typescript'], disableESTransforms: true, keepUnusedImports: true }).code;
      generated.push([join(bp, 'scripts', name), content]);
    }
    const target = join(staged, name);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
  const script = manifest.modules.find(mod => mod.type === 'script');
  if (script?.language !== 'javascript' || !script.entry.startsWith('scripts/')) throw new Error(project.slug + ': invalid manifest script entry');
  const entry = overlay.has('dev/main.js') ? 'dev/main.js' : script.entry.slice('scripts/'.length);
  const { metafile } = await build({
    absWorkingDir: staged, entryPoints: [entry, ...project.standalone], outdir: join(workspace, 'linked', project.slug),
    bundle: true, platform: 'neutral', format: 'esm', target: 'es2022', external, metafile: true, write: false,
    logOverride: { 'different-path-case': 'error' },
  });
  const linked = Object.keys(metafile.inputs);
  for (const name of linked) {
    if (!all.has(name)) throw new Error(project.slug + ': imported a file outside the pack: ' + name);
    for (const dep of metafile.inputs[name].imports) {
      if (!dep.external && (!dep.original?.startsWith('.') || !dep.original.endsWith('.js'))) {
        throw new Error(name + ': Bedrock requires a relative .js import: ' + (dep.original ?? dep.path));
      }
      if (dep.external && !external.includes(dep.path)) throw new Error(name + ': undeclared Minecraft API: ' + dep.path);
    }
  }
  for (const name of all.keys()) {
    if (!linked.includes(name)) throw new Error(project.slug + ': script has no entry point: ' + name);
  }
  if (mode === '--check') {
    for (const [target, data] of generated) {
      if (!existsSync(target) || readFileSync(target, 'utf8') !== data) throw new Error('Regenerate ' + target + ' with npm run build:packs');
    }
  }
  return { project, staged, entry: 'scripts/' + entry, generated };
}

function writeChanged(file, content) {
  if (existsSync(file) && readFileSync(file, 'utf8') === content) return;
  mkdirSync(dirname(file), { recursive: true });
  const temporary = join(dirname(file), '.' + basename(file) + '-' + randomUUID());
  try {
    writeFileSync(temporary, content);
    renameSync(temporary, file);
  } finally {
    rmSync(temporary, { force: true });
  }
}

mkdirSync(join(ROOT, '.build'), { recursive: true });
const workspace = mkdtempSync(join(ROOT, '.build', 'packs-'));
try {
  const builds = [];
  for (const project of projects) builds.push(await prepareScripts(project, workspace));
  if (mode !== '--typecheck') {
    const plans = builds.map(({ project, staged, entry }) => ({ slug: project.slug, staged, entry }));
    execFileSync('python3', [join(ROOT, 'tools/package-packs.py'), mode, workspace], {
      cwd: ROOT, input: JSON.stringify(plans), stdio: ['pipe', 'inherit', 'inherit'],
    });
    if (mode === '--release') {
      for (const { generated } of builds) for (const [file, content] of generated) writeChanged(file, content);
    }
  }
} finally {
  rmSync(workspace, { recursive: true, force: true });
}
