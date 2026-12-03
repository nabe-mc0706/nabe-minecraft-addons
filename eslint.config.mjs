import parser from '@typescript-eslint/parser';
import tsRules from '@typescript-eslint/eslint-plugin';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const packs = [['redstone-cctv', 'tsconfig.cctv.json'], ['stacked-frames', 'tsconfig.frames.json']];
export default packs.map(([slug, project]) => ({
  files: ['addons/' + slug + '/BP/scripts/**/*.js', 'addons/' + slug + '/src/**/*.ts'],
  languageOptions: { parser, parserOptions: { project, tsconfigRootDir: root } },
  plugins: { '@typescript-eslint': tsRules },
  rules: {
    eqeqeq: ['error', 'smart'],
    '@typescript-eslint/no-unused-vars': ['error', { args: 'after-used', caughtErrors: 'none' }],
    '@typescript-eslint/no-floating-promises': ['error', { ignoreVoid: false }],
  },
}));
