import {defineConfig, type Plugin} from 'vite';
import {realpathSync} from 'node:fs';
import ts from 'typescript';
function typescript():Plugin {
  return {
    name: 'sideworld-typescript',
    enforce: 'pre',
    async resolveId(source, importer) {
      if (!importer?.includes('node_modules') || !/^[A-Za-z@]/.test(source)) return;
      let actual: string;
      try { actual = realpathSync(importer); } catch { return; }
      if (actual.replace(/\\/g,'/') === importer) return;
      return this.resolve(source, actual, {skipSelf:true});
    },
    transform(source, id) {
      if (id.includes('node_modules')) {
        const bundled=source.replaceAll('process.env.NODE_ENV','"production"')
          .replace(/\bprocess\.env\b/g,'({})')
          .replace(/\bimport\.meta\.hot\b/g,'undefined')
          .replace(/\bimport\.meta\.env\b/g,'({MODE:"production",PROD:true,DEV:false,SSR:false})');
        return bundled===source ? undefined : bundled;
      }
      if (!/\.[cm]?tsx?$/.test(id)) return;
      return ts.transpileModule(source, { fileName: id, compilerOptions: {
        target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX,
      } }).outputText;
    },
  };
}
export default defineConfig({
  root: 'apps/web',
  resolve: { preserveSymlinks: true, dedupe: ['react','react-dom','react-router'] },
  esbuild: false,
  plugins: [typescript()],
  worker: { plugins: () => [typescript()] },
  build: { outDir: '../../dist', emptyOutDir: true, target: 'es2022', minify: false, cssMinify: false },
  server: { proxy: { '/api': { target: 'http://127.0.0.1:8787' } } },
});
