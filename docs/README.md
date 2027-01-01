# Asterquire Studio · User guide

[Studio](../README.md) · [繁體中文](README.zh-TW.md) · [F1 handbook in Traditional Chinese](../HANDBOOK.md) · [Releases](https://github.com/r3xdj/asterquire-studio/releases)

[Install and start](#install-and-start) · [Create or connect a site](#create-or-connect-a-site) · [Write, preview and publish your first post](#write-preview-and-publish-your-first-post) · [Writing tools and media](#writing-tools-and-media) · [Explore the workspace](#explore-the-workspace) · [Git, deployment and switching devices](#git-deployment-and-switching-devices) · [Source sync](#source-sync) · [Local drafts](#local-drafts) · [Pull and resolve conflicts](#pull-and-resolve-conflicts) · [Asterquire Cloud and offline work](#asterquire-cloud-and-offline-work) · [Privacy and recovery](#privacy-and-recovery) · [Compatibility, updates and removal](#compatibility-updates-and-removal) · [Troubleshooting](#troubleshooting) · [Development, tests and contributions](#development-tests-and-contributions)

![The writing desk and its tools](guide/desk-en.png)

Asterquire Studio works exclusively with [Asterquire Theme](https://github.com/r3xdj/astro-theme-asterquire). Other Astro projects use different content and settings formats. Draft a technical note, arrange a novel into chapters or build a personal site. Your site articles, images and site settings live in your own Astro project. You can still edit and build it after removing Studio. There is no AI service in the application.

**First launch requires internet access and a GitHub account**, even for a local site. Once verified, you can write through a temporary outage. Asterquire Cloud is optional.

## Install and start

For the desktop app, follow [Download and install](../README.md#download-and-install). These steps also cover running Studio from source. Platforms may ship at different times. All installations need Git and npm. For source builds use **Node.js 24.24.0 or a newer 24.x**. Windows and Linux x64 packages prefer the bundled Node 24 runtime and check the system version separately. Site commands in a terminal still rely on system Node.

| Platform | Setup |
| --- | --- |
| Windows x64 | Install [Node.js 24 with npm](https://nodejs.org/en/download/archive/v24.24.0). Run `winget install --exact --id Git.Git`. Open a new terminal. In PowerShell, use `npm.cmd` in place of `npm` if necessary |
| CachyOS x86_64 | On an up-to-date system, run `sudo pacman -S --needed git nodejs-lts-krypton npm`. Start Studio as a regular user in a Wayland session |
| Apple Silicon (arm64) | Follow the [Mac guide](MACOS.md#install-and-open-a-dmg) for local builds and SHA-256 verification. Keep system Node.js 24, npm and Git installed. Check Releases for the arm64 DMG. |

**Opening Studio on a Mac** — Verify the DMG and drag Studio to Applications. Eject the image, then open Studio from Applications. The app has an ad hoc signature and no Apple notarization. If macOS cannot verify the developer, use **System Settings → Privacy & Security → Open Anyway** only after verifying and trusting this copy. Stop if the checksum is wrong or macOS reports damage or malware. Keep Gatekeeper enabled. [Apple’s instructions](https://support.apple.com/en-us/102445)

### GitHub App

Choose **GitHub App** to sign in without configuring Git, SSH or GitHub CLI. Install [Asterquire Studio](https://github.com/apps/asterquire-studio/installations/new) on the account that owns your site. Choose **Only select repositories** and select your private site. Add your separate private settings repository only if you use Asterquire Cloud.

In Studio click **Sign in with GitHub App**. Choose **Copy code**, then **Open GitHub**. Paste the sign-in code only at [github.com/login/device](https://github.com/login/device) and check the app name before approving. Never send the code to another person. Installation selects repositories. Signing in grants Studio your access to them.

- **Existing site** — Choose **Download a private site from GitHub** or open an existing local checkout. A download creates a new folder with the full history of `main`. Pick a private location. History can include draft text, protected sources and password tables.
- **New site** — Create an empty private repository on GitHub with no README or license. Grant the app access. Open a trusted site in Studio and select **Connect an empty private repository** in Settings. Check the selected files before committing. Push separately when ready.
- **Privacy** — Studio uses HTTPS and your GitHub login with `ID+login@users.noreply.github.com` for site commits. It leaves your system Git settings and saved origin unchanged. The app requests read and write access to repository contents and read access to metadata. It can check the main commit. For Actions and deployments use GitHub or the CLI workflow.
- **This device** — Sign-in is session-only by default. Remember it only on a private device. If the system key store is unavailable the session stays in memory. To switch accounts or sign out, save, quit and reopen Studio before connecting a site. Signing out clears this device’s session. Manage the installation and revoke authorization in [GitHub settings](https://github.com/settings/applications).
- **Startup checks** — Studio offers installation for missing tools where supported. Review the package, publisher and command before confirming. If your system needs an administrator or has no supported package manager, follow the official download link. Reopen Studio if your PATH has changed.

**Prefer Git + gh?** Install [GitHub CLI](https://cli.github.com/) and use the commands below only for that mode.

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
git checkout --detach 1a2d22618e10564245e26bccf3e1ae2515b991be
cd ../asterquire-studio
git rev-parse HEAD
npm ci --include=optional
node node_modules/electron/install.js
npm start
```

Run `npm start` in `asterquire-studio` on subsequent visits. If startup stops at the setup screen, select **English** if needed and review each missing requirement. Copy the suggested commands as needed, then select **Check again**. If you installed a tool or changed PATH, close Studio and launch it from a new terminal. See [offline access](#asterquire-cloud-and-offline-work) before traveling.

## Create or connect a site

Keep three sibling folders. `asterquire-studio` holds the application, `astro-theme-asterquire` holds the starter and `my-site` is your own project. Back up and deploy from that third folder.

1. Choose your language on the connection screen. Expand **Create a site or update a theme** (建立新站或更新主題). Choose **Example site** (示例站) for removable sample articles, series and fiction, or **Blank site** (空白站) for an empty project. The Observatory (觀測站) is a fictional setting used only to illustrate a standalone HTML page.
2. For **Theme folder** choose `astro-theme-asterquire` containing `theme.files.json`, `scripts/create.mjs` and `package-lock.json`. Choose its parent as the destination parent. Enter `my-site` as the new folder name. Check the full destination, choose **Create in a new folder** (建立至新資料夾) and confirm only if you trust the scripts. The destination must be new.
3. Click **Check site dependencies** and **Install preview dependencies**. The same action is available after **Inspect** and in **Settings → Local environment**. Review the path first. `npm ci --include=optional` rebuilds `node_modules` and can run scripts. Studio checks the result automatically. Keep the site’s original lockfile and close previews before reinstalling.
4. Under **Connect a Blog**, check the site path. For an existing compatible project use **Browse** to select the site root containing `package.json`, `astro.config.mjs`, `src/` and `source/`. Choose **Inspect**. Check the path and scripts for either workflow. Grant permission to edit files and run scripts only for a trusted project, then click **Enter Studio**. Leave trust unchecked for **Open read-only**.

The installer needs a writable parent folder to keep the old dependencies while npm runs. After 10 minutes it stops and attempts to restore them. For npm workspaces, a linked `node_modules`, custom registry settings or a missing lockfile, review your setup first. The built-in installer accepts only boolean project settings for `install-links`, `legacy-peer-deps`, `engine-strict`, `strict-peer-deps`, `ignore-scripts`, `fund` and `audit`.

Hover over a web address or Markdown link in the editor to see its destination. Hold **Ctrl** and click to open your default browser. On Mac you can use **⌘**. Clicking normally still places the caret.

You can change the language again in **Settings → Interface language**. Try the compass tour on the example site first. It operates on real files. F1 opens the [illustrated handbook](../HANDBOOK.md) with English summaries. Use Ctrl+F to search and Esc to leave.

Prefer the command line? Run either `node scripts/create.mjs ../my-site` for the example site or `node scripts/create.mjs ../my-site --blank` for a blank one in the pinned Theme checkout. Continue at step 3. The generated project builds independently of that checkout.

**Practice on a copy** by running `npm run practice -- --name first "../my-site"` in the Studio source folder after installing your site's dependencies. Reopen with `npm run practice -- --name first`. Copies persist under `Asterquire Practice` in your home folder. Practice skips drafts and protected articles and disables remotes and Cloud. The copy may still contain private media.

## Write, preview and publish your first post

![Editing a post with media and preview](guide/write-en.png)

1. Press Ctrl+N for **New article**. Enter a title. Studio suggests a slug based on the title. Use a short, unique slug such as `night-walk`. Under **Create locally as**, choose **Draft**. In **Category path**, select a category or enter `Notes`. This field is required even on a blank site. For two levels, enter `Notes / Travel`. Click **Create draft**.
2. Type `/` in the editor to insert blocks such as tables, equations and theorems, or `@` to reference another post. Ctrl+K finds commands and Ctrl+Shift+Enter toggles focus.
3. Drop images into the media strip, then drag a thumbnail to a paragraph. Paste or crop images, import a URL and arrange shared or per-post assets in folders. Ctrl+Z removes the inserted Markdown reference. An imported file stays on disk. Review references before moving or renaming assets, including external and dynamically generated links.
4. Save with Ctrl+S or save all with Ctrl+Shift+S. In the preview pane, select **Include drafts** and **Start live preview**. Press Ctrl+Shift+E if the pane is hidden. Use writing preview for fast edits and full preview for a build with Pagefind search. Keep author previews local. Port forwarding could expose unpublished work.
5. For a public article, click **Publish draft** at the bottom of the editor. Check that **New status** is **Published**. Verify the slug, Taipei publication time and destination. Select **Confirm move** and review the path before choosing **Confirm publication**. Find the article in `source/_posts/YYYY-MM/` alongside its media folder. This step only updates local files.
6. Clear **Include drafts**. Run **Preflight** to review production pages, URLs, images, feeds, search and reader locks. You can also run these commands in the site folder. Open the URL the terminal prints and press Ctrl+C to stop.

```sh
npm run check
npm run build
npm run preview
```

## Writing tools and media

### Search and replace across files

1. Press Ctrl+Shift+F to search indexed local files and unsaved edits. Opt in to drafts, locked originals and stickies only when needed. Password lists and documents with detected credential fields are skipped. Expand **Context** to check nearby lines or click a match to open its source.
2. Save edits and resolve recovered buffers and conflicts. Choose **Replace across files**. Replacement starts case-sensitive with source code excluded. An empty replacement deletes the match.
3. Select **Regular expression** and search for `Figure-(\d+)`. Replacing with `Fig. $1` changes “Figure-12” to “Fig. 12”. Use JavaScript Unicode patterns without enclosing slashes. Replacements support `$1` through `$99`, `$<name>`, `$&` and `$$`. Matching runs line by line and stops on empty matches or timeout.
4. Select individual occurrences, even on the same line. **Select all replaceable matches** covers only the displayed results (up to 250). Lines over 1,000 characters are read-only. Choose **Preview changes** to review removed and added lines, including updated references and timestamps. Go back to adjust the selection or choose **Confirm replacement** and accept the dialog to write the files.
5. Choose **Undo batch** in this view or open the replacement in version history later. If any affected file has changed, search again or compare versions before editing further.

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

## Review a site before publishing

**Site health** is at the top of Preflight. Save your work first. Choose a count to open the first missing image, broken internal link or HTML finding. Use the filters below to see the rest. Expand the review queue and the list of public posts with no direct links from other public posts. An article can still be reachable from a project, menu or index.

**HTML compatibility** compares saved markup with the bundled 0.2 Theme rules. For example, a disclosure built with `details` and `summary` works. An unsupported tag appears as text. An event handler on an image is removed. The checker skips code samples and leaves the manuscript untouched. It also reads page bodies and Markdown in project and resource descriptions. Use the site preview to confirm layout, particularly on older and customized sites. A clean report does not verify custom site code.

**Publication preview** compares saved content and commits separately. Check the baseline beside each result. Cached `origin/main` can be stale. When a remote comparison is unavailable you may only see local differences from HEAD. A changed URL appears as a removal and an addition. Drafts and protected originals are excluded. A published protected page can still expose its title. Check images, styles and generated indexes in a local build. This preview makes no network requests, commits or deployments.

### Set up a writing routine

- Select **Schedule a review** in the editor. Pick a date for one reminder or repeat every six or twelve months. In the article library open **Article reviews** to finish or remove a reminder. The next interval starts on the day you finish. Reviews stay on this device.
- Save a template from an unlocked article. **Copy current body** includes unsaved Markdown and omits the header and files. Review image paths and private details before saving. Press Ctrl+N to see the template before creating a post.
- Try the desktop (1440), tablet (768) and phone (390) widths above the embedded Astro preview. **Custom preview width** accepts 240–3840 CSS pixels. This tests layout only.
- With full board sync enabled on both devices, send a shared idea from [Studio for Android](https://github.com/r3xdj/asterquire-studio-android). After a successful sync, open the card from Home or dismiss the request on this device. Neither action publishes it. Older clients may show a trailing comment in the memo. Keep that line intact until you cancel the request on the phone.

### Upgrade from Theme 0.1

Back up your whole site including ignored files. Select a separate, trusted checkout of the new Theme under **Create a site or update a theme**. Check version, configuration keys, content format and capabilities. Resolve core conflicts before applying. Keep a copy of custom settings and compare the actual site after the upgrade. The 0.2.1 installer can update 0.1 and 0.2.0 sites. For the command line use [the new Theme checkout](https://github.com/r3xdj/astro-theme-asterquire/tree/v0.2.1-beta#readme). Original 0.1 and 0.2 sealing scripts exclude protected entries marked `draft: true` or `published: false`. If Studio cannot recognize those scripts, it warns and blocks the build check. Keep unfinished protected writing in the protected drafts folder.

## Explore the workspace

![Site and editor settings](guide/settings-en.png)

| Task | Where to start |
| --- | --- |
| Capture an idea | Use Ctrl+Shift+L for the writing board, deadlines and goals. Ctrl+Shift+J opens sticky notes that belong to your website. Check visibility before posting |
| Organize long works | Explore linked articles in the map, reserve a place in a series, reuse a work in multiple collections, edit novel chapters and export PDF or EPUB |
| Manage site content | Edit categories, tags, fragments, links, projects, standalone pages and your bio. Review affected files before a batch operation |
| Show your skills | Open **Skills & interests** from the desk. Choose from 58 skill and tool icons and 31 field icons. Type a name and choose **Custom Fields** to use its first letter or your own artwork. Existing sites keep their saved icons. Change names and colors or use text, emoji or a site image. Drag or press Alt+Left/Right to reorder. Apply and save `source/about/index.md`. Include any new image under `source/img/` in the same commit |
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

**Project icons.** Open Site content → `projects.yml`, then expand a group and a project. Under **Project icon (optional)**, pick a built-in icon, enter one symbol or emoji, or choose a site image from the media library. The library previews PNG, JPEG, GIF and WebP. For SVG or AVIF, enter the `/img/` path and check it in the site preview. The image will be public. Apply the form, save and preview `/projects/`. **No icon** removes the setting and leaves the image file in place. If the control is missing, update Studio first, then the theme, and reconnect the site.

**Related articles.** Expand a project and select **Related articles**. Search by title, series, category, tag or slug. Check several posts and use the arrows to set their order. Apply and save. Open a post from the project card, then follow the link at the end of the post back to that card. Removing a link keeps the post. Only public, unlocked articles are eligible. A missing or unpublished selection stays visible in Studio so you can replace it. The theme omits it from the public list. Studio updates references when you rename a public post to another public slug.

The updated theme allows formatting HTML in posts and project descriptions. Use code fences for examples. Put interactive content in a sandboxed embed or a separate site. Preview uses the theme installed in your workspace, so update older sites to get the new rendering rules.

For a standalone page, prepare a static folder or ZIP containing `index.html`. Choose a destination such as `projects/gallery`. Review dependencies, external resources, replacements and retained files. Confirming writes to `source/public/`. Test dynamically loaded assets in a browser and exclude source files and private data from the package.

### Edit a project file

Use Ctrl+K to find the source workspace under advanced tools. Open a file with Ctrl+P. Ctrl+Alt+G jumps to a line. Cross-file search includes unsaved source edits. Use site search for article content. On trusted projects you can run the Astro and TypeScript diagnostics in a temporary copy. Dependencies and generated types may differ from your full site, so run a production build too.

### Follow a link and resume writing

Hold Ctrl (⌘ on macOS) and click an article link, wiki link or heading reference in the editor. The destination opens in Studio. Local images have a preview and a shortcut to the media library. External web links open in your default browser. A normal click places the cursor.

Quit normally or switch sites to remember the active tab, selection and scroll position on this computer. If a file changes elsewhere, Studio opens it without applying the old position. Recovered edits still go through the usual conflict checks.

## Git, deployment and switching devices

![Reviewing individual changes in Git](guide/git-en.png)

1. **Start locally.** The starter creates a site without a Git repository. In the left sidebar open **Git** and verify the site path. For a new site choose **Initialize local Git repository** and confirm the folder. The branch should now read `main`. If the site already has a repository, skip initialization. Check `git rev-parse --show-toplevel`, `git branch --show-current` and `git remote -v` instead. Studio requires the site itself to be the working tree root.
2. **Create a local commit.** Save all tabs. Review **Content & assets** and **Code & settings**. Select the relevant files, including media and related deletions. A first commit needs the complete site source, scripts, package files, lockfiles, `theme.lock.json` and `.gitignore`. Check the selection for private files. Enter a **Commit message**, click the commit button showing the file count and choose **Run operation**. This keeps the commit local.
3. **Connect a remote when ready.** Create your own empty private repository. Use **Connect an empty private repository** in GitHub App mode. For Git + gh, in the site folder run `git remote add origin YOUR_PRIVATE_URL`, replacing the placeholder with its SSH or HTTPS URL without embedded credentials. Never use the Studio or Theme repository as your destination. In the Git panel click **Refresh** and expand **Access check**. Verify the account, remote URL and branch rules. GitHub CLI login, Git authentication, read access and write access are checked separately.
4. **Review before syncing.** Check [Source sync](#source-sync) before transferring files. If `origin/main` exists, [review incoming changes](#pull-and-resolve-conflicts) before applying them. A new empty remote has no branch to pull yet.
5. **Publish the commits.** Check every outgoing commit on `main`. Click **Push main** and verify the destination before confirming. If the branch requires a pull request, use a separate branch in an external Git client. Only an accepted push confirms a remote update. It may trigger production deployment. On [Cloudflare Pages](https://github.com/r3xdj/astro-theme-asterquire/blob/main/docs/deploy.md), publish only the site's `dist/` folder.

When a push updates main, the Git panel follows that exact commit for up to 90 seconds. It checks at most six times and stops when main advances or you switch sites. A successful GitHub Actions build does not confirm a Pages deployment. Once Cloudflare Pages reports success for that commit, you can open the configured HTTPS site. If your GitHub App or account cannot read checks, open the commit on GitHub. Studio keeps the same account and permissions. Use **Check Actions and Pages** for a fresh look at the current main.

### Before you push

The footer follows the file you are editing. **Unsaved** means the editor has changes. **Saved · Uncommitted** means Git has not recorded them. **Committed · Not pushed** means your local history contains a change that has not reached the remote. **Synced** needs a recent comparison with remote main. When offline, check the local status and refresh Git after reconnecting. Sync and website deployment are separate.

When you push main, Studio reads the committed site and compares its references with the remote revision. This catches an old post pointing to a newly deleted image, even if you never edited that post. The check covers internal links in Markdown and HTML, wiki links and embeds, section anchors, images, covers and related project articles. It does not run a site build or contact external links.

- **New** lists problems introduced by the outgoing revision. Confirmed errors stop the push. Existing problems and uncertain routes are listed separately or marked as warnings. You can continue to the usual confirmation.
- Select a title to open the source at the reported line. Choose a proposed replacement to see exactly what will change. **Apply to editor** changes one reference. Undo with Ctrl+Z (⌘Z on macOS). If the file has changed since the commit, Studio leaves your edits alone.
- Save and commit the correction, then push again. A change on disk alone cannot fix a link in an earlier commit.

### Linux keyring

In **Local environment → GitHub App**, expand **Linux keyring**. If automatic detection leaves you in session-only mode on Hyprland and you use KWallet 6, choose **KWallet 6** for the next launch. Save your work, quit Studio completely and reopen it. Create or unlock the default wallet if KDE asks. Enter its password only in the system dialog. Choose **Check keyring again**, then sign in and enable remembering the login. If you use a Secret Service provider instead, choose the libsecret option.

This changes only Studio on this device. Return to **Automatic** and restart to undo the choice. A launch argument takes precedence. Switching providers does not migrate saved sign-ins. If the keyring stays unavailable you can keep writing and sign in again next session.

### Source sync

**If the remote comparison fails**, check **Access check → Remote read**. Ahead and behind counts use the last known tracking revision. Git over HTTPS can lack credentials even when GitHub CLI is signed in. Choose **Review GitHub sign-in** first. For GitHub App, check the account and the repositories selected during installation. To switch methods, save your work, restart Studio and choose GitHub App before opening a site. If you already use Git + gh, choose **Review access → Use GitHub CLI this session** and confirm the account and URL. Studio supplies the helper per HTTPS Git command for that GitHub source until you switch or close the workspace. No Git configuration changes. To switch to GitHub App, save your work, restart Studio and choose the sign-in method before opening the site. For a network error or timeout, reconnect first.

If only download consent is missing, choose **Review download settings**. Check the account, repository and device before allowing full downloads. Choose **Save device preferences**, then **Review and pull again**. History includes private files already committed, even with protected file sync off. Jumping to a setting never grants permission, saves a choice or applies a change.

Source sync and **Local drafts** are available from 0.2. The repair buttons require 0.3. Check which controls your installed version provides before switching devices.

A public website can have a **private source repository**. Anyone who can read the repository can read committed drafts, protected originals, passwords and earlier versions. Reader locks only apply to the built site. Deleting a file or adding it to `.gitignore` leaves old commits intact.

1. On **each device**, open **Git → Source sync → Review scope**. Verify the account, repository, visibility, fetch and push URLs, permissions and commit IDs. Compare **Local paths** with **Local history contains**. An ignored or untracked file may have been committed in the past. A tracked file can have both staged and unstaged edits.
2. Choose what this device can send. A new verified private connection with write access preselects ordinary drafts, their assets and sticky boards containing drafts. You can turn this off. Locked originals, their assets and the **entire** `source/_protected/.post-passwords.json` require separate consent. Never approve this group to share a single password. Leave it off if any record must stay private.
3. Decide separately whether the device may download full Git history. A remote diff preview can download Git objects even if you cancel the pull. Fetch, pull and a fresh clone may bring in earlier versions of sensitive files. If this device must never receive them, skip these operations, including external clones. File filters and ignore rules cannot enforce that boundary.
4. If you changed the scope, click **Save device preferences**, read the confirmation and choose **Run operation**. This does not add files. To include an ignored file, review its path, select it and click **Include selected**. This records Git’s intent to add the path. File contents remain unstaged and `.gitignore` stays unchanged. In the changes list, explicitly select the files again and confirm a commit. Include related media, moves, deletions and password changes together. Fix missing files or conflicting entries before retrying.

A public or unverified source blocks sensitive commits. If the branch history contains sensitive files, even a later deletion cannot make it safe to push to a public repository. Offline, save locally. Recheck the scope after a change of account, destination, visibility or revision. A blocked push stops the entire operation. Git cannot omit a file from a commit being pushed. Turning off a category does not remove files from disk, the index or history.

### Local drafts

In a trusted, editable site, open **Git → Local drafts** even before initializing Git. This editor stores plain text under `workspaces/<site-key>/local-drafts/` in Studio’s data directory. Back up the profile separately. Site builds, previews, Git and Asterquire Cloud do not use these files.

- **Write.** Enter a title and Markdown body. Click **Save locally** or press Ctrl+S. Reopen the draft in the same workspace. If the saved file changed while you were editing, use **Save a local copy**. **Archive** keeps the text available for **Unarchive**.
- **Copy in.** Save a regular site draft first. Select it and choose **Copy to device**. Only the title and body are copied. The original, metadata, attachments and Git history remain where they were. Locked drafts are excluded.
- **Copy out.** Save locally, choose **Export as site draft…**, enter a new slug and category and review `source/_drafts/<slug>.md`. Click **Confirm copy to site**. The local original stays intact. Open the new ordinary draft and check image links before publishing. It can now enter Git history.

### Pull and resolve conflicts

Save open tabs and check for recovered buffers, staged changes and untracked files. Commit or stash work you intend to keep and back up any ignored files that collide with incoming paths. On `main`, choose **Review and pull → View changes** or go directly to **View remote changes**. Inspect the target revision and files. Use **Fast-forward** when only the remote has new commits. If either tip changes, review again. A background check for the remote tip does not apply changes.

If both sides have new commits, first preserve both versions. To replay local commits on top of the remote version, select **Advanced · Replay local commits** and choose **Rebase**. Resolve and stage each conflict before clicking **Continue rebase**, or choose **Abort rebase**. Check the result before pushing.

**Merge sticky notes** is available when Git has all three conflict versions of `source/stickies/stickies.yml`. Studio matches notes by ID. Select **Compare three versions** to reveal one conflicting field in the common base, local copy and remote copy. Hide it again before sharing your screen. Choose local or remote for conflicting fields, deletions, introduction and ordering. When **Keep both** is available, the remote keeps its ID and the local copy becomes a draft note with a new ID in the same file. **Merge and stage** updates the whole file, including draft notes. Review it before continuing. A clean Git text merge can still combine changes you did not intend. Public and draft notes travel together in one file, so a draft note also requires draft consent.

## Asterquire Cloud and offline work

**Offline writing.** Before disconnecting, launch Studio online in the profile you will use and install the site dependencies for previews. Keep the same `gh` account signed in, the local tools installed and the global Git name and email configured. When GitHub is temporarily unreachable, Studio can reuse the previous verification for that account. Signing out, changing accounts or using a new Studio profile requires online verification again. Save changes locally during an outage. After reconnecting, review remote changes before pushing.

**Asterquire Cloud** can sync selected preferences, pins, approved templates and plans. In Settings pair each workspace on each device with a separate private GitHub repository you administer. Grant access to the GitHub App or use SSH with Git + gh. Start with an empty repository, then reuse it on the other device. Full board sync includes titles and notes. Mark private cards local-only before pairing. Old values can remain in Git history. Work locally offline, then let automatic retries run or sync manually. Check both the last confirmed version and the pending count. Move the actual site and media separately using Git and backups.

**Choose how much to share.** Plans can share progress for explicitly linked articles and an optional sync title. Full board also shares manually created ideas, card names, notes and categories. Use the same mode on both devices. A device set to plans only will pause when it encounters full board data. Review the sharing scope and pair with full board enabled, or turn off plan syncing. Enabling Git draft sync does not enable Cloud sharing.

**Pausing and resolving conflicts.** A card marked local-only stops receiving and sending edits on this device. A previously shared card can remain on the remote board and in its history. After reconnecting, review conflicts before retrying. If a linked article is missing, check the site’s Git history and slug before relinking. Avoid deleting version or deletion records in the settings repository. They keep offline edits from silently restoring removed cards.

### Pair a second computer

1. On the first device, open the cloud icon in a regular workspace. Enter the owner and repository name or paste its GitHub URL. Verify the resolved destination. Practice mode keeps remotes disabled.
2. Select what to share. For instance, share saved writing layouts but leave font size unchecked if the two displays need different sizes. Confirm the repository and wait for the first successful sync.
3. On the other device, connect the same site, pair the same settings repository and enable the same groups. For board sync, select the full board on both devices. Resolve any differences before continuing.
4. Before switching devices, save and push the site separately. On the receiving device, check for local changes before pulling. Unsaved tabs, local history, autosave intervals and machine-specific paths stay on the original device.

## Privacy and recovery

- Fresh sites ignore `source/_drafts/`, `source/_protected/` and the password file. Ignored, untracked originals stay local until explicitly added. Ignore rules cannot erase tracked history. Keep separate encrypted backups of originals, media and passwords.
- Local protected originals and password files remain readable. Static reader locks expose metadata and ciphertext that permits offline password guessing. Public images, past deployments and source files remain outside that protection. Keep secrets out of the site. Remote image links cause browsers to contact third parties. Check usage rights and privacy.
- When a file changes both on disk and in a tab, review the conflict and merge or keep both versions. In **Settings → History**, preview autosaves, local copies and trash. Load a single earlier document as an unsaved tab to compare it. Restoring a whole operation can affect multiple files.
- Before migration, updates or removal, save and quit. Back up the full site including hidden files and unpushed commits, plus the complete Studio data directory including `recovery.key`, history and unsaved buffers. A settings export omits the full work and history. Protect access to the backups as carefully as the originals.

### Restore settings

In Settings, open the local backup and restore tool. Choose groups such as appearance, pins or templates. Each workspace holds one manual backup. Export named files if you need multiple versions. Preview the backup and check each group before restoring. A selected group replaces the current list, so save unsaved work first. If needed, preview the previous settings and restore those groups again.

### After an interrupted save

Keep the current site and complete Studio data directory together. Reopen the same trusted workspace, check the paths and review any pending operation. Compare recovered buffers and images before committing. If a file changed externally or the recovery data looks damaged, copy both directories before further edits. Avoid a Git reset or history cleanup until you have a verified copy.

## Compatibility, updates and removal

| Studio 0.3.2-beta | Project requirement |
| --- | --- |
| Theme version | `asterquire.version` in `package.json` from `0.1.0-beta` up to but excluding `0.3.0-0` |
| Protocol and content | `asterquire.theme` and `asterquire.format` both `1` with matching required files and `src/content.config.ts` |
| Capabilities | `articles`, `library`, `designer`, `site`, `services`, `theme-updates`, `profile-icons` |

**Theme upgrades** are independent of Studio. Make a separate backup. Restart Studio, inspect the existing site and choose **Create a site or update a theme → Update or restore**. Point to a clean checkout pinned to the new revision. Click **Review changes**. Check the commit, settings and file lists. Move custom work into overrides and resolve conflicts before **Back up and apply locally**. Use **Restore last backup** to undo the most recent upgrade, or quit Studio and run `node scripts/theme.mjs rollback` in the site. Restoration stops on conflicting edits. Reinstall site dependencies, check, build and preview before committing.

**Studio updates** appear under the star at the top left. View the installed version and release notes or check for updates now. Studio checks GitHub Releases once at launch, even before sign-in. Beta builds include newer prereleases. Expand **Release notes** for formatted changes. Viewing or closing the notice keeps reminders on for the next launch. If GitHub is unavailable, Studio labels the last known update. Only **Ignore this version** stops reminders for that release. Later versions still trigger a notice. You can still check manually and choose **Undo ignore**.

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
| Git unavailable | For a trusted site, use **Git → Recheck environment**. Check that `git rev-parse --show-toplevel` points to the site itself. For read-only access, reconnect and verify the project before enabling editing |
| Preview stale or search missing | Install site dependencies, check the last successful build time and restart full preview. Run a separate site build before publishing |
| Work missing on another device | On the original device, check [Local drafts](#local-drafts), unsaved tabs, unpushed commits, ignored files, local history and separate backups |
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

Desktop tests need a graphical session. On headless Linux prefix each of the three desktop commands with `xvfb-run -a`. The unpacked packaging check covers Windows and Linux x64 and Apple Silicon. Use `npm run mac:dmg` on an arm64 Mac for the disk image. Run the history check in a full clone with a clean worktree. Generate disposable test inputs in the system temporary directory and clean up afterwards. Commit only the test code and assertions.

Open an [issue](https://github.com/r3xdj/asterquire-studio/issues) with platform, architecture, versions, minimal steps and expected behavior. Focused pull requests with tests and documentation are welcome. Leave out personal work, credentials, raw logs, workspaces and test artifacts.

Product direction and design by [r3xdj](https://github.com/r3xdj) with OpenAI Codex. Codex assisted with implementation, design, tests and documentation. Original code and artwork use the [MIT license](../LICENSE). Keep the copyright and license notices when redistributing. Your own writing and images remain yours. See [CREDITS](../CREDITS.md) for Electron, CodeMirror, Lucide, Simple Icons, Font Awesome Free and other third-party terms.

## Linux x64

Check the release page for availability. Verify the source and SHA-256 in the download folder. Choose one format and quit after saving before updating. Your package manager checks dependencies. GitHub CLI is optional for GitHub App users. Removing Studio leaves your sites and profile in your home directory.

| Format | Install or update | Remove |
| --- | --- | --- |
| Arch / CachyOS | `sudo pacman -U ./file.pkg.tar.zst` | `sudo pacman -R asterquire-studio` |
| Debian / Ubuntu | `sudo apt install ./file.deb` | `sudo apt remove asterquire-studio` |
| Fedora | `sudo dnf install ./file.rpm` | `sudo dnf remove asterquire-studio` |

Substitute the actual filename. Open Asterquire Studio from your application menu. The packages record `pacman`, `deb` or `rpm` in `/opt/asterquire-studio/resources/install-source`. Use the same package manager for updates and removal. For the standalone AppImage, run `chmod +x ./file.AppImage` and launch it directly. It normally needs FUSE. If you create a desktop shortcut, point it at a fixed absolute path and replace the file there when updating.

### Local packaging and verification

Use a clean x86_64 Linux clone with Node 24.24.0, npm, Git, Bash, GNU coreutils / tar, diffutils, gzip, bsdtar, zstd, desktop-file-utils, dpkg-deb, rpm, rpmbuild and rpm2cpio. Run `npm ci --include=optional` and `npm run release` to build locally. Run `node scripts/verify-release.mjs out linux` to check all four packages and the update metadata, then run `sha256sum -c SHA256SUMS-linux-x64.txt` in out. Run `bash tests/linux-versions.sh` with vercmp, dpkg and rpm available.

The three native formats share one verified linux-unpacked tree. Hold the tool versions, input files and SOURCE_DATE_EPOCH (defaults to the commit timestamp) constant and compare hashes after rebuilding. Before distribution, test dependencies, installation, launch, upgrade, removal and profile retention on each target distribution.
