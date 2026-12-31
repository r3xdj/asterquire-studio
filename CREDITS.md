# Credits · 製作與授權

**Asterquire Studio（星冊）** · [r3xdj](https://github.com/r3xdj) 與 OpenAI Codex 共同企劃與設計。Codex 參與介面、圖示、程式、測試及文件。原創程式與隨附的原創圖文採用 [MIT](LICENSE)。作者另行加入的文章、圖像及資料由各自權利人決定授權。

Product direction and design by r3xdj with OpenAI Codex. Codex assisted with implementation, visual design, tests and documentation. Keep the copyright and license with redistributed copies. Your own writing and artwork remain yours.

## Design and engineering · 設計與工程

- [Electron](https://www.electronjs.org/), Chromium and [Node.js](https://nodejs.org/) provide the desktop runtime. Installers use electron-builder, Windows NSIS and, on Apple Silicon, [@electron/osx-sign](https://github.com/electron/osx-sign) for ad hoc app signatures. Windows and Linux include a Node license under `resources/runtime`. Mac apps use system Node.js and carry Electron and Chromium notices in `Contents/Resources`.
- [React](https://react.dev/) powers the interface. [CodeMirror](https://codemirror.net/) and Lezer provide editing, syntax and language services. TypeScript, Volar and Astro provide diagnostics. The PDF formatter draws on the author's hexo-md2pdf implementation.
- Git and GitHub CLI are external tools. Optional settings sync uses Git. Playwright powers automated desktop exercises.
- [Lucide](https://lucide.dev/license) interface icons carry the ISC license and retain the Feather icons MIT notice. The star and pen artwork belongs to Asterquire.
- [markdown-it](https://github.com/markdown-it/markdown-it), its extensions and [KaTeX](https://katex.org/) provide Markdown and mathematics.
- Brand paths come from [Simple Icons](https://simpleicons.org/) (CC0) and [Font Awesome Free](https://fontawesome.com/license/free) by Fonticons, Inc. (icons under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), code under MIT). The interface scales and recolors icons. Brand names and marks belong to their owners. Their inclusion does not imply endorsement.

第三方程式、字型與圖示沿用原授權。散布時請保留相關著作權、授權和修改說明。使用商標前請確認品牌規範。感謝所有上游維護者、翻譯與無障礙測試貢獻者。

## Direct dependencies · 直接相依

Versions and licenses come from the release lockfile. For transitive dependencies, consult package-lock.json and the license files installed by npm ci. Build tools are listed even when excluded from the delivered application.

| Package | Version | License | Use |
| --- | --- | --- | --- |
| [@astrojs/language-server](https://www.npmjs.com/package/@astrojs/language-server) | 2.17.5 | MIT | Development / bundling |
| [@codemirror/autocomplete](https://www.npmjs.com/package/@codemirror/autocomplete) | 6.20.4 | MIT | Development / bundling |
| [@codemirror/commands](https://www.npmjs.com/package/@codemirror/commands) | 6.11.2 | MIT | Development / bundling |
| [@codemirror/lang-css](https://www.npmjs.com/package/@codemirror/lang-css) | 6.3.1 | MIT | Development / bundling |
| [@codemirror/lang-html](https://www.npmjs.com/package/@codemirror/lang-html) | 6.4.12 | MIT | Development / bundling |
| [@codemirror/lang-javascript](https://www.npmjs.com/package/@codemirror/lang-javascript) | 6.2.5 | MIT | Development / bundling |
| [@codemirror/lang-json](https://www.npmjs.com/package/@codemirror/lang-json) | 6.0.2 | MIT | Development / bundling |
| [@codemirror/lang-markdown](https://www.npmjs.com/package/@codemirror/lang-markdown) | 6.5.3 | MIT | Development / bundling |
| [@codemirror/lang-yaml](https://www.npmjs.com/package/@codemirror/lang-yaml) | 6.1.4 | MIT | Development / bundling |
| [@codemirror/language](https://www.npmjs.com/package/@codemirror/language) | 6.13.1 | MIT | Development / bundling |
| [@codemirror/language-data](https://www.npmjs.com/package/@codemirror/language-data) | 6.5.2 | MIT | Development / bundling |
| [@codemirror/lint](https://www.npmjs.com/package/@codemirror/lint) | 6.9.8 | MIT | Development / bundling |
| [@codemirror/search](https://www.npmjs.com/package/@codemirror/search) | 6.7.3 | MIT | Development / bundling |
| [@codemirror/state](https://www.npmjs.com/package/@codemirror/state) | 6.7.6 | MIT | Development / bundling |
| [@codemirror/theme-one-dark](https://www.npmjs.com/package/@codemirror/theme-one-dark) | 6.1.3 | MIT | Development / bundling |
| [@codemirror/view](https://www.npmjs.com/package/@codemirror/view) | 6.44.5 | MIT | Development / bundling |
| [@electron/asar](https://www.npmjs.com/package/@electron/asar) | 4.3.4 | MIT | Development / bundling |
| [@electron/osx-sign](https://www.npmjs.com/package/@electron/osx-sign) | 1.3.3 | BSD-2-Clause | macOS app signing |
| [@fortawesome/free-brands-svg-icons](https://www.npmjs.com/package/@fortawesome/free-brands-svg-icons) | 7.3.1 | (CC-BY-4.0 AND MIT) | Application |
| [@lezer/highlight](https://www.npmjs.com/package/@lezer/highlight) | 1.2.5 | MIT | Development / bundling |
| [@lezer/javascript](https://www.npmjs.com/package/@lezer/javascript) | 1.5.8 | MIT | Application |
| [@lezer/markdown](https://www.npmjs.com/package/@lezer/markdown) | 1.8.3 | MIT | Development / bundling |
| [@neilsustc/markdown-it-katex](https://www.npmjs.com/package/@neilsustc/markdown-it-katex) | 1.0.0 | MIT | Application |
| [@osdlc/markdown-link](https://www.npmjs.com/package/@osdlc/markdown-link) | 0.13.1 | MIT OR Apache-2.0 | Application |
| [@resvg/resvg-js](https://www.npmjs.com/package/@resvg/resvg-js) | 2.6.2 | MPL-2.0 | Development / bundling |
| [@types/markdown-it](https://www.npmjs.com/package/@types/markdown-it) | 14.2.0 | MIT | Development / bundling |
| [@types/node](https://www.npmjs.com/package/@types/node) | 24.19.5 | MIT | Development / bundling |
| [@types/proper-lockfile](https://www.npmjs.com/package/@types/proper-lockfile) | 4.1.4 | MIT | Development / bundling |
| [@types/react](https://www.npmjs.com/package/@types/react) | 19.3.4 | MIT | Development / bundling |
| [@types/react-dom](https://www.npmjs.com/package/@types/react-dom) | 19.3.0 | MIT | Development / bundling |
| [@types/semver](https://www.npmjs.com/package/@types/semver) | 7.8.0 | MIT | Development / bundling |
| [@types/yauzl](https://www.npmjs.com/package/@types/yauzl) | 3.4.0 | MIT | Application |
| [chokidar](https://www.npmjs.com/package/chokidar) | 6.0.1 | MIT | Application |
| [diff](https://www.npmjs.com/package/diff) | 9.0.0 | BSD-3-Clause | Development / bundling |
| [electron](https://www.npmjs.com/package/electron) | 45.8.3 | MIT | Development / bundling |
| [electron-builder](https://www.npmjs.com/package/electron-builder) | 26.18.0 | MIT | Development / bundling |
| [entities](https://www.npmjs.com/package/entities) | 8.1.0 | BSD-2-Clause | Application |
| [esbuild](https://www.npmjs.com/package/esbuild) | 0.28.2 | MIT | Development / bundling |
| [fflate](https://www.npmjs.com/package/fflate) | 0.8.4 | MIT | Application |
| [font-list](https://www.npmjs.com/package/font-list) | 2.1.0 | MIT | Application |
| [highlight.js](https://www.npmjs.com/package/highlight.js) | 11.13.0 | BSD-3-Clause | Development / bundling |
| [image-size](https://www.npmjs.com/package/image-size) | 2.4.0 | MIT | Application |
| [ipaddr.js](https://www.npmjs.com/package/ipaddr.js) | 2.5.0 | MIT | Application |
| [json5](https://www.npmjs.com/package/json5) | 2.2.3 | MIT | Application |
| [katex](https://www.npmjs.com/package/katex) | 0.19.6 | MIT | Application |
| [lucide-react](https://www.npmjs.com/package/lucide-react) | 1.98.0 | ISC | Application |
| [markdown-it](https://www.npmjs.com/package/markdown-it) | 15.3.0 | MIT | Application |
| [markdown-it-anchor](https://www.npmjs.com/package/markdown-it-anchor) | 10.1.1 | Unlicense | Application |
| [markdown-it-container](https://www.npmjs.com/package/markdown-it-container) | 4.0.0 | MIT | Application |
| [markdown-it-footnote](https://www.npmjs.com/package/markdown-it-footnote) | 3.0.3 | MIT | Application |
| [markdown-it-task-lists](https://www.npmjs.com/package/markdown-it-task-lists) | 2.1.1 | ISC | Application |
| [micromark](https://www.npmjs.com/package/micromark) | 4.0.3 | MIT | Application |
| [micromark-extension-math](https://www.npmjs.com/package/micromark-extension-math) | 3.1.0 | MIT | Application |
| [mime-types](https://www.npmjs.com/package/mime-types) | 2.1.35 | MIT | Application |
| [node-diff3](https://www.npmjs.com/package/node-diff3) | 4.0.0 | MIT | Application |
| [node-linux-x64](https://www.npmjs.com/package/node-linux-x64) | 24.24.0 | MIT | Platform runtime |
| [node-win-x64](https://www.npmjs.com/package/node-win-x64) | 24.24.0 | MIT | Platform runtime |
| [parse5](https://www.npmjs.com/package/parse5) | 8.1.1 | MIT | Application |
| [playwright-core](https://www.npmjs.com/package/playwright-core) | 1.66.1 | Apache-2.0 | Development / bundling |
| [png-to-ico](https://www.npmjs.com/package/png-to-ico) | 3.0.2 | MIT | Development / bundling |
| [postcss](https://www.npmjs.com/package/postcss) | 8.5.35 | MIT | Application |
| [postcss-value-parser](https://www.npmjs.com/package/postcss-value-parser) | 4.2.0 | MIT | Application |
| [prettier](https://www.npmjs.com/package/prettier) | 3.10.3 | MIT | Development / bundling |
| [proper-lockfile](https://www.npmjs.com/package/proper-lockfile) | 4.1.2 | MIT | Application |
| [react](https://www.npmjs.com/package/react) | 19.3.1 | MIT | Application |
| [react-dom](https://www.npmjs.com/package/react-dom) | 19.3.1 | MIT | Application |
| [react-easy-crop](https://www.npmjs.com/package/react-easy-crop) | 6.3.0 | MIT | Application |
| [react-select](https://www.npmjs.com/package/react-select) | 5.10.2 | MIT | Application |
| [saxes](https://www.npmjs.com/package/saxes) | 6.0.0 | ISC | Application |
| [semver](https://www.npmjs.com/package/semver) | 7.8.6 | ISC | Application |
| [simple-icons](https://www.npmjs.com/package/simple-icons) | 16.42.0 | CC0-1.0 | Application |
| [typescript](https://www.npmjs.com/package/typescript) | 5.9.3 | Apache-2.0 | Development / bundling |
| [xss](https://www.npmjs.com/package/xss) | 1.0.17 | MIT | Application |
| [yaml](https://www.npmjs.com/package/yaml) | 2.9.1 | ISC | Application |
| [yauzl](https://www.npmjs.com/package/yauzl) | 3.4.0 | MIT | Application |
| [zod](https://www.npmjs.com/package/zod) | 4.6.7 | MIT | Development / bundling |
