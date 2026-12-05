import { isAbsolute } from 'node:path';
import { defineConfig } from 'wxt';
import baseConfig from './wxt.config';

/**
 * Isolated build for real-backend E2E. It writes to WXT_E2E_OUT_DIR instead of `.output`, so the build the
 * installed browser extension may be using is never overwritten. It does not touch the extension manifest
 * (no key, id, permissions or storage change), so the installed extension, its IndexedDB, the Chrome profile
 * and Quant RP Helper data are unaffected.
 */
const outDir = process.env.WXT_E2E_OUT_DIR;
if (!outDir || !isAbsolute(outDir) || /(^|[\\/])\.output([\\/]|$)/u.test(outDir)) {
  throw new Error('WXT_E2E_OUT_DIR must be an absolute directory that is not the default .output.');
}

export default defineConfig({ ...(baseConfig as object), outDir });
