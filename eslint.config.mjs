import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTypeScript from 'eslint-config-next/typescript';

const root = fileURLToPath(new URL('.', import.meta.url));
const frontendLayers = ['shared', 'entities', 'features', 'widgets', '_pages', '_app'];
const isCore = /^src\/server\/(?:core\/|modules\/[^/]+\/(?:domain|application)\/)/;
const coreDependencies = /^(?:next|react|react-dom|drizzle-orm|better-sqlite3|openai)(?:\/|$)/;
const coreAdapters = /^src\/(?:contracts(?:\/|$)|server\/(?:composition(?:[./]|$)|config(?:\/|$)|(?:[^/]+\/)*(?:http|infrastructure)(?:\/|$)))/;

function projectPath(filename) {
  return relative(root, filename).split(sep).join('/');
}

function localTarget(filename, specifier) {
  if (specifier.startsWith('@/')) return projectPath(resolve(root, 'src', specifier.slice(2)));
  if (specifier.startsWith('.')) return projectPath(resolve(dirname(filename), specifier));
  if (isAbsolute(specifier)) return projectPath(specifier);
  return null;
}

function importViolation(source, target, specifier) {
  if (source.startsWith('src/frontend/')) {
    if (target?.startsWith('src/server/') || target === 'src/server') {
      return 'Frontend modules must access server behavior through the API.';
    }
    if (target?.startsWith('src/frontend/')) {
      const [, , sourceLayer, sourceSlice] = source.split('/');
      const [, , targetLayer, targetSlice] = target.split('/');
      if (frontendLayers.indexOf(targetLayer) > frontendLayers.indexOf(sourceLayer)) {
        return 'Import from a lower frontend layer.';
      }
      if (sourceLayer === targetLayer && sourceLayer !== 'shared' && sourceSlice !== targetSlice) {
        return 'Import other slices from a higher layer that composes them.';
      }
    }
  }
  if (isCore.test(source) && (coreDependencies.test(specifier) || (target && coreAdapters.test(target)))) {
    return 'Keep framework, database, provider, and transport dependencies outside the server core.';
  }
  if (source.startsWith('src/contracts/') && specifier !== 'zod' && !target?.startsWith('src/contracts/')) {
    return 'Contracts may import Zod and other contract modules.';
  }
}

const importBoundaries = {
  create(context) {
    const filename = context.physicalFilename;
    const source = projectPath(filename);

    function checkImport(node) {
      const specifier = node.source?.value;
      if (typeof specifier !== 'string') return;

      const message = importViolation(source, localTarget(filename, specifier), specifier);
      if (message) context.report({ node: node.source, message });
    }

    return {
      ImportDeclaration: checkImport,
      ExportNamedDeclaration: checkImport,
      ExportAllDeclaration: checkImport,
      ImportExpression: checkImport,
    };
  },
};

export default defineConfig([
  ...nextVitals,
  ...nextTypeScript,
  globalIgnores([
    '.next/**',
    '.superpowers/**',
    'out/**',
    'coverage/**',
    'playwright-report/**',
    'test-results/**',
    'next-env.d.ts',
  ]),
  {
    files: ['src/**/*.{js,jsx,ts,tsx}'],
    ignores: ['src/**/*.test.{ts,tsx}'],
    plugins: { devlog: { rules: { 'import-boundaries': importBoundaries } } },
    rules: { 'devlog/import-boundaries': 'error' },
  },
]);
