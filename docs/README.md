# Asterquire Studio · User guide

[Studio](../README.md) · [繁體中文](README.zh-TW.md) · [F1 handbook in Traditional Chinese](../HANDBOOK.md) · [Releases](https://github.com/r3xdj/asterquire-studio/releases)

[Install and start](#install-and-start) · [Create or connect a site](#create-or-connect-a-site) · [Write, preview and publish your first post](#write-preview-and-publish-your-first-post) · [Writing tools and media](#writing-tools-and-media) · [Explore the workspace](#explore-the-workspace) · [Git, deployment and switching devices](#git-deployment-and-switching-devices) · [Asterquire Cloud and offline work](#asterquire-cloud-and-offline-work) · [Privacy and recovery](#privacy-and-recovery) · [Compatibility, updates and removal](#compatibility-updates-and-removal) · [Troubleshooting](#troubleshooting) · [Development, tests and contributions](#development-tests-and-contributions)

![The writing desk and its tools](guide/desk-en.png)

Asterquire Studio works exclusively with [Asterquire Theme](https://github.com/r3xdj/astro-theme-asterquire). Other Astro projects use different content and settings formats. Draft a technical note, arrange a novel into chapters or build a personal site. Your Markdown, images and settings live in your own Astro project. You can still edit and build it after removing Studio. There is no AI service in the application.

**First launch requires internet access and a GitHub account**, even for a local site. Once verified, you can write through a temporary outage. Asterquire Cloud is optional.

## Install and start

These steps run Studio from source. Check [Releases](https://github.com/r3xdj/asterquire-studio/releases) for available packages. Platforms may ship at different times. All installations need Git, GitHub CLI (`gh`) and npm. For source builds use Node.js **24.x (24.24.0 recommended)**. Desktop packages prefer the bundled Node 24 runtime and check the system version separately. Site commands in a terminal still rely on system Node.

| Platform | Setup |
| --- | --- |
| Windows x64 | Install [Node.js 24 with npm](https://nodejs.org/en/download/archive/v24.24.0). Run `winget install --exact --id Git.Git` and `winget install --exact --id GitHub.cli`. Open a new terminal. In PowerShell, use `npm.cmd` in place of `npm` if necessary |
| CachyOS x86_64 | On an up-to-date system, run `sudo pacman -S --needed git github-cli nodejs-lts-krypton npm`. Start Studio as a regular user in a Wayland session |
| macOS arm64 or x64 | Development from source only. GitHub Actions runs source and desktop tests on a macOS runner. Mac packages are unavailable and input methods still need testing on physical hardware. Follow the [macOS guide](MACOS.md). Run `brew install node@24 git gh` and `export PATH="$(brew --prefix node@24)/bin:$PATH"`. Run `node scripts/check-macos.mjs` after installing Studio dependencies |

Check the tools, your commit identity and your GitHub session.

```sh
node -v
npm -v
git --version
gh --version
git config --global --get user.name
git config --global --get user.email
gh auth status --hostname github.com
```

Run only the commands you need below. Replace NAME and EMAIL with the name and verified or GitHub noreply address you want recorded in commit history. Global settings affect other repositories under the same user account. Follow the CLI prompts to sign in through a browser.

```sh
git config --global user.name "NAME"
git config --global user.email "EMAIL"
gh auth login --hostname github.com
```

Choose a writable parent folder. Clone Studio and the matching Theme separately. Record the Studio commit printed by `git rev-parse HEAD` for rollback. If you already have the desktop app, only the Theme clone and checkout are needed to create a new site.

```sh
git clone https://github.com/r3xdj/asterquire-studio.git
git clone https://github.com/r3xdj/astro-theme-asterquire.git
cd astro-theme-asterquire
git checkout --detach 90c13f828f19d46dff5d0fc6cff81fafa276f368
cd ../asterquire-studio
git rev-parse HEAD
npm ci --include=optional
node node_modules/electron/install.js
npm start
```

Run `npm start` in `asterquire-studio` on subsequent visits. If startup stops at the setup screen, switch to English, check each reason, copy the suggested commands as needed and retry. During temporary outages keep using the account previously verified on this device.

## Create or connect a site

Keep three sibling folders. `asterquire-studio` holds the application, `astro-theme-asterquire` holds the starter and `my-site` is your own project. Back up and deploy from that third folder.

1. Expand **Create a site or update a theme** (建立新站或更新主題). Choose **Example site** (示例站) for removable sample articles, series and fiction, or **Blank site** (空白站) for an empty project. The Observatory (觀測站) is a fictional setting used only to illustrate a standalone HTML page.
2. For **Theme folder** choose `astro-theme-asterquire` containing `scripts/create.mjs`. Choose its parent as the destination parent. Enter `my-site` as the new folder name. Check the full destination, choose **Create in a new folder** (建立至新資料夾) and confirm only if you trust the scripts. The destination must be new.
3. To connect an existing compatible project, go straight to **Connect a Blog** (連接 Blog 專案). Browse to the site root containing `package.json`, `astro.config.mjs`, `src/` and `source/`. Choose **Inspect** (檢查). For either workflow, verify the site path before continuing. Leave trust unchecked for read-only access. Grant permission to edit files and run scripts only for trusted projects. Click **Enter Studio** (進入工作室).
4. Switch the interface via **Settings → Interface language** (設定 → 介面語言) if needed. Open another terminal in **`my-site`** and run `npm ci --include=optional` to enable site previews. Try the compass tour on the example site first. It operates on real files. F1 opens the [illustrated handbook](../HANDBOOK.md) in Traditional Chinese. Use Ctrl+F to search and Esc to leave.

Prefer the command line? Run either `node scripts/create.mjs ../my-site` for the example site or `node scripts/create.mjs ../my-site --blank` for a blank one in the pinned Theme checkout. Continue at step 3. The generated project builds independently of that checkout.

**Practice on a copy** by running `npm run practice -- --name first "../my-site"` in the Studio source folder after installing your site's dependencies. Reopen with `npm run practice -- --name first`. Copies persist under `Asterquire Practice` in your home folder. Practice skips drafts and protected articles and disables remotes and Cloud. The copy may still contain private media.

## Write, preview and publish your first post

![Editing a post with media and preview](guide/write-en.png)

1. Press Ctrl+N for a draft. Give it a title and a short URL slug. Type `/` in the editor to insert blocks such as tables, equations and theorems, or `@` to reference another post. Ctrl+K finds commands and Ctrl+Shift+Enter toggles focus.
2. Drop images into the media strip, then drag a thumbnail to a paragraph. Paste or crop images, import a URL and arrange shared or per-post assets in folders. Ctrl+Z removes the inserted Markdown reference. An imported file stays on disk. Review references before moving or renaming assets, including external and dynamically generated links.
3. Save with Ctrl+S or save all with Ctrl+Shift+S. In the preview pane, include drafts and start live preview. Press Ctrl+Shift+E if the pane is hidden. Use writing preview for fast edits and full preview for a build with Pagefind search. Keep author previews local. Port forwarding could expose unpublished work.
4. When ready, publish the draft (發布草稿) to move it and its media to the local articles folder. Turn off draft previews. Run **Preflight** to review the production pages, URLs, images, feeds, search and reader locks. You can also run these commands in the site folder. Open the URL the terminal prints and press Ctrl+C to stop.

```sh
npm run check
npm run build
npm run preview
```

## Writing tools and media

### From a note to a draft

1. Press Ctrl+Shift+L and enter a title, notes and a target date. Move the card through drafting, proofreading and ready to publish. Attach an existing article or create a draft from a template. Moving a card does not publish the article.
2. To reuse a structure, open a regular draft or article and save it as a template from the toolbar. Review the headings first. You can also use the current unsaved text. Locked documents cannot be used for this shortcut.
3. In editor preferences, try autosave every 30 seconds for articles only. Autosave starts off and is local to each workspace on each device. If you are composing text with an input method, finish selecting characters before using shortcuts. Autosave waits for the next cycle during composition.

### Link two posts

Save the target post first. For a post with slug `first-note`, type `@first-note#` in a second post and select a section. To use your own label, select text first, then open the article reference tool. Use a reference for a link or an embed to show the passage in place. Check backlinks on the map after saving. If you rename the slug, review the list of updated references and check any links from outside the site yourself.

### Prepare a cover

Drag a local image into the article, choose it as artwork and open the crop tool. Choose the aspect ratio before positioning the focal point. Use the arrow keys or zoom slider for small adjustments. Compare the home card with the full page. If you use a remote image, decide between a local copy and a direct link. A direct link can stop working when the source changes.

To move a local asset, save open documents first. Select it in the media library, press F2, choose a folder and review affected files before applying. Keep the original if some references are uncertain. To undo a whole import, first check for later references, then inspect the transaction in History.

### Preview as a reader

Use the reading password option when creating a locked draft. It lives under `source/_protected/_drafts/`. Include drafts to switch between author view and reader testing. Check the title and hint before publishing. Verify a production build with draft previews off. Keep password files out of public repositories.

For a proof copy, open a Markdown document and choose **PDF** below its title. This captures the current editor contents, including unsaved edits. Choose A4, A5 or Letter and check equations and page breaks. The article file stays unchanged.

## Explore the workspace

![Site and editor settings](guide/settings-en.png)

| Task | Where to start |
| --- | --- |
| Capture an idea | Use Ctrl+Shift+L for the writing board, deadlines and goals. Ctrl+Shift+J opens sticky notes that belong to your website. Check visibility before posting |
| Organize long works | Explore linked articles in the map, reserve a place in a series, reuse a work in multiple collections, edit novel chapters and export PDF or EPUB |
| Manage site content | Edit categories, tags, fragments, links, projects, standalone pages and your bio. Review affected files before a batch operation |
| Show your skills | Open **Skills & interests** from the desk. Choose from 58 skill and tool icons and 34 field icons. Change names and colors or use text, emoji or a site image. Drag or press Alt+Left/Right to reorder. Apply and save `source/about/index.md`. Include any new image under `source/img/` in the same commit |
| Customize your site | Open the visual designer in site settings. Compare desktop and phone layouts in light and dark modes. Review, apply and save. Your writing fonts, layout and autosave preferences live separately in Studio settings |

Set the reader language in `src/lib/site.json`. Review branding in `presentation.json` and menus in `navigation.json` in the same folder. Set `siteUrl` and `base` in `services.json` before publishing. Optional external services stay off until configured. Keep custom styles in `assets/custom.css`. See the [configuration guide](https://github.com/r3xdj/astro-theme-asterquire/blob/main/CONFIGURATION.md) for details.

### Add a personal timeline

Open **Site content → Experience** in the About section. The example site starts with editable groups. On a blank site, click **Add group** first.

1. Name a group, for example **Field notes**. Click **Add entry**, fill in the title and start the date or period with `YYYY/MM` or `YYYY-MM`. The monthly chart counts an entry in its first month.
2. Enter an optional category such as **Night walks**. Type a tag such as **Observation**, then press Enter or click **Add**. You can add several tags, drag them into order or click a tag to remove it. Suggestions come from existing content. Group names, categories and individual tags can each contain up to 40 characters.
3. Filter by month or category, or search by title, date or tag. Drag a group or entry to reorder it. You can also focus it and use Alt+Up/Down. Hidden entries retain their positions. Open an entry and choose **Move to group** to transfer it. Empty a group before removing it.
4. Apply the form to the editor, review the YAML and save. Preview the About page. Commit `source/about/timeline.yml` together with any timestamp change to `source/about/index.md`.

The new format stores each group under `groups` with a `title` and an `items` list. Entries use `date`, `title`, optional `category` and an optional `tags` list. Existing `certificate`, `competition` and `activity` lists stay in place. On older themes the form keeps the original group and category choices and still accepts custom tags. To use custom groups, [update the theme](#compatibility-updates-and-removal) and reconnect. Move old entries individually if you want to reorganize them. Back up the timeline before reverting to an older theme that cannot read groups.

#### Choose which filters readers see

Under **Experience filters on the site**, use **Show by default** to switch the category and tag filters on or off independently. Both start enabled. To show only tags, clear **Category filter** and keep **Tag filter** checked. For a group with no tags, select it and hide **Tag filter** under **Current group**. Choose **Inherit** to follow the site default again. The two choices are independent.

These settings affect the filter buttons on the About page. The badges on individual entries stay visible, and you can still filter in Studio. Apply and save, then preview the page. If the controls are missing, update the theme and reconnect.

For manual edits, use `filters.category` and `filters.tag` in `source/about/timeline.yml`. Each value is a boolean. Omitted top-level keys default to `true`. Omitted keys in a group's `filters` inherit the corresponding top-level value. The original three lists use the top-level defaults. Studio leaves the keys absent until you use the controls.

### Arrange a collection

1. Open the library editor and create or select a book. Add work from the library and arrange the reading order. A work can appear in more than one collection. Hiding it keeps its position. Removing it from a collection leaves the original intact.
2. Save the catalog and manuscripts. Include `source/_collections/library.json` and any new artwork when committing. For a serialized novel, keep ideas for future chapters in the novel settings. Private ideas stay on this device. Add a level-two heading to the manuscript when the chapter is ready.
3. Export the saved selection as EPUB 3 or A5 PDF. Exclude private pieces first. Proofread remote media, math and custom blocks separately. PDF pagination can change with local fonts.

### Design and preview a page

In site settings, open the visual designer and select a page. Try a text card, use alignment guides to place it and check the phone layout separately. Compare both color schemes and inspect the proposed changes before saving. To customize the workbench instead, open the writing layout with Ctrl+, while editing.

For a standalone page, prepare a static folder or ZIP containing `index.html`. Choose a destination such as `projects/gallery`. Review dependencies, external resources, replacements and retained files. Confirming writes to `source/public/`. Test dynamically loaded assets in a browser and exclude source files and private data from the package.

### Edit a project file

Use Ctrl+K to find the source workspace under advanced tools. Open a file with Ctrl+P. Ctrl+Alt+G jumps to a line. Cross-file search includes unsaved source edits. Use site search for article content. On trusted projects you can run the Astro and TypeScript diagnostics in a temporary copy. Dependencies and generated types may differ from your full site, so run a production build too.

## Git, deployment and switching devices

![Reviewing individual changes in Git](guide/git-en.png)

- The starter leaves Git setup to you. **Only in a new site root**, run `git init -b main`. For a remote, create an empty private repository of your own and run `git remote add origin YOUR_PRIVATE_URL` with the actual credential-free URL. Never point the site at the Studio or Theme remote. For existing repositories, check the root, branch and `git remote -v` first.
- Open the Git panel. Review the diff, select the intended files, include media and related deletions, enter a message and confirm the commit. The initial site commit should include the build scripts, package and lock files, site source and `theme.lock.json`. Commits stay local until you push.
- Before pulling, save your work and deal with local changes. With a clean tree, fetch, review incoming changes and use **Pull --rebase**. If there are conflicts, compare both sides, merge, stage the resolved files and continue the rebase, or abort it. Avoid force pushing to retry a failed push.
- Check the account, fetch and push URLs, and outgoing commits. GitHub CLI login, Git's SSH key or HTTPS credentials, read access, write access and branch rules are separate checks. Use a pull request when required. Only a real push accepted by the server confirms a remote branch update.
- Pushing can trigger production deployment. For [Cloudflare Pages](https://github.com/r3xdj/astro-theme-asterquire/blob/main/docs/deploy.md), publish only the site's `dist/` folder. Check the deployment result and the live site separately.

After a push, query Actions and Pages in the Git panel. Compare the remote main commit with the one you sent. GitHub workflows and the Cloudflare Pages report appear separately. If the provider has not reported a deployment, check its dashboard and the live URL.

## Asterquire Cloud and offline work

**Asterquire Cloud** can sync selected preferences, pins, approved templates and plans. In Settings pair each workspace on each device with a separate private GitHub repository you administer, using SSH. Start with an empty repository, then reuse it on the other device. Full board sync includes titles and notes. Mark private cards local-only before pairing. Old values can remain in Git history. Work locally offline, then let automatic retries run or sync manually. Check both the last confirmed version and the pending count. Move the actual site and media separately using Git and backups.

### Pair a second computer

1. On the first device, open the cloud icon in a regular workspace. Enter the owner and repository name or paste its GitHub URL. Verify the resolved destination. Practice mode keeps remotes disabled.
2. Select what to share. For instance, share saved writing layouts but leave font size unchecked if the two displays need different sizes. Confirm the repository and wait for the first successful sync.
3. On the other device, connect the same site, pair the same settings repository and enable the same groups. For board sync, select the full board on both devices. Resolve any differences before continuing.
4. Before switching devices, save and push the site separately. On the receiving device, check for local changes before pulling. Unsaved tabs, local history, autosave intervals and machine-specific paths stay on the original device.

## Privacy and recovery

- Fresh sites ignore `source/_drafts/`, `source/_protected/` and the password file. Ignored files stay out of new commits and remote builds. Ignore rules cannot erase tracked history. Keep separate encrypted backups of originals, media and passwords.
- Local protected originals and password files remain readable. Static reader locks expose metadata and ciphertext that permits offline password guessing. Public images, past deployments and source files remain outside that protection. Keep secrets out of the site. Remote image links cause browsers to contact third parties. Check usage rights and privacy.
- When a file changes both on disk and in a tab, review the conflict and merge or keep both versions. In **Settings → History**, preview autosaves, local copies and trash. Load a single earlier document as an unsaved tab to compare it. Restoring a whole operation can affect multiple files.
- Before migration, updates or removal, save and quit. Back up the full site including hidden files and unpushed commits, plus the complete Studio data directory including `recovery.key`, history and unsaved buffers. A settings export omits the full work and history. Protect access to the backups as carefully as the originals.

### Restore settings

In Settings, open the local backup and restore tool. Choose groups such as appearance, pins or templates. Each workspace holds one manual backup. Export named files if you need multiple versions. Preview the backup and check each group before restoring. A selected group replaces the current list, so save unsaved work first. If needed, preview the previous settings and restore those groups again.

### After an interrupted save

Keep the current site and complete Studio data directory together. Reopen the same trusted workspace, check the paths and review any pending operation. Compare recovered buffers and images before committing. If a file changed externally or the recovery data looks damaged, copy both directories before further edits. Avoid a Git reset or history cleanup until you have a verified copy.

## Compatibility, updates and removal

| Studio 0.1.0-beta | Project requirement |
| --- | --- |
| Theme version | `asterquire.version` in `package.json` from `0.1.0-beta` up to but excluding `0.2.0-0` |
| Protocol and content | `asterquire.theme` and `asterquire.format` both `1` with matching required files and `src/content.config.ts` |
| Capabilities | `articles`, `library`, `designer`, `site`, `services`, `theme-updates`, `profile-icons` |

**Theme upgrades** are independent of Studio. Make a separate backup. Restart Studio, inspect the existing site and choose **Create a site or update a theme → Update or restore**. Point to a clean checkout pinned to the new revision. Click **Review changes**. Check the commit, settings and file lists. Move custom work into overrides and resolve conflicts before **Back up and apply locally**. Use **Restore last backup** to undo the most recent upgrade, or quit Studio and run `node scripts/theme.mjs rollback` in the site. Restoration stops on conflicting edits. Reinstall site dependencies, check, build and preview before committing.

**Studio updates** appear under the star at the top left. View the installed version and release notes or check for updates now. Studio checks GitHub Releases in the background. Beta builds include newer prereleases. Remind yourself tomorrow or skip a version.

- Windows x64 NSIS and Linux x64 AppImage installations can opt into downloads of matching assets with GitHub SHA-256 digests. Studio verifies and caches the file only. A digest from the same host cannot independently establish publisher identity. Verify the source and publisher, save, quit and install manually. Use the original package manager for pacman, deb or rpm updates and removal.
- To upgrade or roll back a source installation, clone Studio in a fresh folder, run `git checkout --detach COMMIT` with a verified revision and repeat dependency installation. For packages, use a trusted compatible earlier build. If the older app cannot read newer formats, preserve current data and use a separate copy of the pre-upgrade backup.
- Remove NSIS installations via Windows Installed apps. For AppImage or source, quit and remove only the application file or checkout. Manage site folders, Studio data, practice copies and private remotes separately.

## Troubleshooting

**Workspace in use**. Close the other Studio window before retrying. After a crash, allow about 15 seconds for the old lock to expire. If Studio loses the lock, copy unsaved text to a safe location outside the site. Reopen and compare with the files on disk. Never delete the lock by hand. The lock coordinates Studio instances sharing the same local temporary directory. It cannot stop external editors, command-line tools or another computer from changing files.

| Symptom | What to try |
| --- | --- |
| Setup screen persists | Repeat the version and sign-in checks from the same terminal. Check PATH, profile write access and system Node. Relaunch after installing tools |
| Electron fails to start | Check CPU architecture and download connectivity, then rerun `npm ci --include=optional` and `node node_modules/electron/install.js` in Studio |
| Project rejected | Select the actual site root. Check the compatibility table. Upgrade or migrate on a copy. Changing a version number alone is unsafe |
| Preview stale or search missing | Install site dependencies, check the last successful build time and restart full preview. Run a separate site build before publishing |
| Work missing on another device | Check the original device for unsaved tabs, unpushed commits, ignored files, local history and independent backups |
| Update unavailable | Wait for rate limits, connectivity or the platform asset. Never run a damaged or unverifiable download |

## Development, tests and contributions

Use both checkouts above. Run `npm ci --include=optional` in the pinned Theme checkout as well. From the Studio root set `$env:ASTERQUIRE_THEME = (Resolve-Path ../astro-theme-asterquire).Path` in PowerShell or `export ASTERQUIRE_THEME="$(cd ../astro-theme-asterquire && pwd)"` in Bash.

```sh
git config core.hooksPath .githooks
npm run check
npm test
npm run test:sync
npm run test:preview
npm run test:desktop
node tests/profile-badges.cjs
node tests/timeline.cjs
npm run pack
node scripts/public-check.mjs --history --clean
```

Desktop tests need a graphical session. On headless Linux prefix each of the three desktop commands with `xvfb-run -a`. The unpacked packaging check targets Windows and Linux x64. Run the history check in a full clone with a clean worktree. Generate disposable test inputs in the system temporary directory and clean up afterwards. Commit only the test code and assertions.

Open an [issue](https://github.com/r3xdj/asterquire-studio/issues) with platform, architecture, versions, minimal steps and expected behavior. Focused pull requests with tests and documentation are welcome. Leave out personal work, credentials, raw logs, workspaces and test artifacts.

Product direction and design by [r3xdj](https://github.com/r3xdj) with OpenAI Codex. Codex assisted with implementation, design, tests and documentation. Original code and artwork use the [MIT license](../LICENSE). Keep the copyright and license notices when redistributing. Your own writing and images remain yours. See [CREDITS](../CREDITS.md) for Electron, CodeMirror, Lucide, Simple Icons, Font Awesome Free and other third-party terms.
