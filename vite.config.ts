import { defineConfig } from 'vite'
import preact from '@preact/preset-vite'
import tailwindcss from '@tailwindcss/vite'
import cssInjectedByJsPlugin from "vite-plugin-css-injected-by-js"
import {fileURLToPath, URL} from "node:url";
import {readFileSync} from "node:fs";

// Bondage Club Mod SDK is built from the `vendor/bondage-club-mod-sdk` submodule.
// `scripts/sync-sdk.mjs` copies the submodule's `src/` into `.built-sdk/` and
// applies any local patches from `patches/bcmodsdk/`. The alias below points
// Vite at the patched copy — never directly at the submodule, so the submodule
// stays pristine. The SDK source expects a `VERSION` global (normally injected
// by its own Rollup build), so we supply it from the submodule's package.json
// via Vite's `define`.
const bcModSdkVersion: string = JSON.parse(
  readFileSync(fileURLToPath(new URL('./vendor/bondage-club-mod-sdk/package.json', import.meta.url)), 'utf-8'),
).version

// https://vite.dev/config/
const bmmInitialization = `
if(window.bmm){
console.warn('BMM already initialized');
}else{
window.bmm={};
window.bmm.shadowRootContainer=document.createElement('div');
window.bmm.shadowRootContainer.style='position:fixed;z-index:650;';
window.bmm.shadowRoot=window.bmm.shadowRootContainer.attachShadow({mode: 'closed'});
window.bmm.root=document.createElement('div');
window.bmm.root.id='root';
window.bmm.shadowRoot.appendChild(window.bmm.root);
if(document.body){
document.body.appendChild(window.bmm.shadowRootContainer);
}else{
document.addEventListener('DOMContentLoaded', function() {
document.body.appendChild(window.bmm.shadowRootContainer);
});
}
`;

const styleContainer = `window.bmm.shadowRoot`

function isCSSRequest(request: string): boolean {
  const CSS_LANGS_RE = /\.(css|less|sass|scss|styl|stylus|pcss|postcss|sss)(?:$|\?)/;

  return CSS_LANGS_RE.test(request);
}

export default defineConfig({
  plugins: [
    preact(),
    tailwindcss(),
    cssInjectedByJsPlugin({
      preRenderCSSCode: (cssCode) =>
        cssCode.replace(/(-?(?:\d+(?:\.\d*)?|\.\d+))rem\b/g, (_, value: string) =>
          `${Number((Number.parseFloat(value) * 16).toFixed(4))}px`,
        ),
      injectCode(cssCode, { styleId, useStrictCSP, attributes }) {
        let attributesInjection = '';

        for (const attribute in attributes) {
          attributesInjection += `elementStyle.setAttribute('${attribute}', '${attributes[attribute]}');`;
        }

        return `if(typeof document != 'undefined'){var elementStyle = document.createElement('style');${
          typeof styleId == 'string' && styleId.length > 0 ? `elementStyle.id = '${styleId}';` : ''
        }${
          useStrictCSP ? `elementStyle.nonce = ${styleContainer}.querySelector('meta[property=csp-nonce]')?.content;` : ''
        }${attributesInjection}elementStyle.appendChild(document.createTextNode(${cssCode}));${styleContainer}.appendChild(elementStyle);}`;
      },
      dev: {
        enableDev: true,
        removeStyleCode(devId: string) {
          return `{
              (function removeStyleInjected() {
                  const elementsToRemove = ${styleContainer}.querySelectorAll("style[data-vite-dev-id='${devId}']");
                  elementsToRemove.forEach(element => {
                      element.remove();
                  });
              })()
          }`
        },
      }
    }),
    {
      name: 'initial-bmm',
      enforce: 'post',
      generateBundle(_, bundle) {
        for (const file in bundle) {
          if (file.endsWith('.js')) {
            const chunk = bundle[file]
            if (chunk.type === 'chunk' && chunk.isEntry) {
              chunk.code = '(()=>{' + bmmInitialization.replace(/[\n\t]+/g, '')
                + chunk.code + '}})()'
            }
          }
        }
      },
      transform(src, id) {
        if (isCSSRequest(id)) {
          return {
            code: bmmInitialization + '}' + src,
            map: null,
          }
        }
      }
    },
  ],
  base: './',
  define: {
    VERSION: JSON.stringify(bcModSdkVersion),
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      'bondage-club-mod-sdk': fileURLToPath(new URL('./.built-sdk/index.ts', import.meta.url)),
    },
  },
  build: {
    modulePreload: false,
    sourcemap: 'hidden',
    rolldownOptions: {
      input: 'src/main.tsx',
      output: {
        entryFileNames: '[name].js',
      },
    }
  },
  server: {
    cors: true,
  }
})
