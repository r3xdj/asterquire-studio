# Asterquire Studio · 星冊

**English** · [繁體中文](README.zh-TW.md) · [User guide](docs/README.md) · [Releases](https://github.com/r3xdj/asterquire-studio/releases) · [Live demo](https://asterquire.pages.dev/)

Asterquire Studio is the dedicated desktop editor for [Asterquire Theme](https://github.com/r3xdj/astro-theme-asterquire). It opens sites built with this theme only. Write a post beside its Astro preview, drag photos into the text and arrange the same stories into several books. Site articles and media stay in your site folder.

![Writing desk](docs/guide/desk-en.png)

## Quick start

To run **v0.2.0-beta** from source, install Node.js 24.24.0 or a newer 24.x, npm, Git and GitHub CLI. Set your global Git name and email, then sign in with `gh auth login`. The first launch requires internet access. Keep the verified account signed in to write through a temporary outage.

[Windows x64 and CachyOS Wayland setup](docs/README.md#install-and-start) · [Linux x64 packages](docs/README.md#linux-x64) · [Apple Silicon setup](docs/MACOS.md)

**Mac first launch** · Check [Releases](https://github.com/r3xdj/asterquire-studio/releases) for the arm64 DMG. After [verifying the disk image](docs/MACOS.md#install-and-open-a-dmg), drag Studio into Applications, eject the DMG and open Studio there. The app is ad hoc signed and has no Apple notarization. If macOS cannot verify the developer, confirm the source and checksum before using **System Settings → Privacy & Security → Open Anyway**. Stop if the app is damaged or flagged as malware.

From a new working directory, run these commands to open Studio with a sample site ready to connect. In PowerShell you can use `npm.cmd`. For a **blank site**, add `--blank` to the `create.mjs` line.

```sh
git clone https://github.com/r3xdj/astro-theme-asterquire.git
cd astro-theme-asterquire
git checkout --detach d55eea8641ed0afa6f9b122e641380ac1007674c
node scripts/create.mjs ../my-site --lang en
cd ../my-site
npm ci --include=optional
cd ..
git clone https://github.com/r3xdj/asterquire-studio.git
cd asterquire-studio
npm ci --include=optional
node node_modules/electron/install.js
npm start
```

On the connection screen, choose **English** if needed. Under **Connect a Blog**, browse to `my-site` and click **Inspect**. Check the path and scripts. For a trusted site, select the permission to edit files and run scripts, then click **Enter Studio**. Leave it unchecked for **Open read-only**.

Already have a compatible site? Start at `git clone https://github.com/r3xdj/asterquire-studio.git`. Install the site dependencies separately in its own folder for preview. Studio accepts Asterquire Theme 0.1.x and 0.2.x from 0.1.0-beta with protocol and content format 1. See the [compatibility table](docs/README.md#compatibility-updates-and-removal).

## Write a post

Press Ctrl+N, enter a title and check the slug, for example `night-walk`. Choose **Draft**. **Category path is required** even on an empty site. Choose an existing category or type `Notes`, then click **Create draft**.

Drag in a photo, type `/` to insert a block or `@` to link another post. Save with Ctrl+S. In the preview pane select **Include drafts** and **Start live preview**. Press Ctrl+K to find a command.

![Editing an article beside its live preview](docs/guide/write-en.png)

Try the library editor to collect posts into a book and export EPUB or PDF. The example site's Observatory (觀測站) is a standalone HTML page set in a fictional location.

**Prefer to keep a draft off Git entirely?** Open [Git → Local drafts](docs/README.md#local-drafts). Save the title and Markdown in Studio’s local profile, outside the site. The text is unencrypted. Back it up separately.

## Make the site yours

Use **Skills & interests** to edit your profile. Pick from 58 skill and tool icons and 34 field icons, or use an image of your own. Open the visual designer to compare phone and desktop layouts. Set the public URL and base path in `src/lib/services.json` before publishing.

![Editing the site settings](docs/guide/settings-en.png)

## Publish when ready

[Review the site](docs/README.md#review-a-site-before-publishing) for broken links, missing images and HTML changes. Preview which URLs a push could add or remove. Set a review date for a post you want to revisit.

Choose **Publish draft**, check the URL and date, then choose **Confirm move** and **Confirm publication**. This moves the post and its images locally. Run **Preflight**. New sites start without Git. [Initialize Git in the site folder](docs/README.md#git-deployment-and-switching-devices), review the changes and commit the files you want. A push can trigger deployment. Publish only the site's `dist/` folder. [Git and deployment guide](docs/README.md#git-deployment-and-switching-devices)

**Working on two computers?** Use [Git → Source sync → Review scope](docs/README.md#source-sync) on each one. Use a private source repository. Review the incoming changes before a fast-forward. Asterquire Cloud settings and board sharing use a separate private repository.

![Selecting files for a commit](docs/guide/git-en.png)

- **Backups.** New sites ignore drafts, protected originals and password files. Back them up separately. Reader passwords cannot protect source files or public images. Optional Asterquire Cloud syncs selected settings and plans. Recover earlier edits in **Settings → History**. [Privacy and recovery](docs/README.md#privacy-and-recovery)
- **Updates.** Click the star to check Studio releases. Verify downloads before installing. To change the Theme, review the diff under **Update or restore**. You can restore the last backup there. [Upgrade, roll back or uninstall](docs/README.md#compatibility-updates-and-removal)
- **Removal.** Use the system uninstaller or package manager. For source or AppImage, remove only the app after saving and quitting. Keep the site and Studio data.

[Full guide](docs/README.md) · [F1 handbook in Traditional Chinese](HANDBOOK.md) · [Troubleshooting](docs/README.md#troubleshooting)

## Contributing

Run `npm run check` and `npm test` before opening a pull request. See the [test guide](docs/README.md#development-tests-and-contributions). For [bug reports](https://github.com/r3xdj/asterquire-studio/issues), include your OS, version and steps to reproduce. Leave out private files and credentials.

Designed and developed by [r3xdj](https://github.com/r3xdj) with OpenAI Codex. [MIT license](LICENSE) · [Credits and third-party licenses](CREDITS.md)
