# Asterquire Studio · 星冊

**English** · [繁體中文](README.zh-TW.md) · [Download and install](#download-and-install) · [User guide](docs/README.md) · [Releases](https://github.com/r3xdj/asterquire-studio/releases) · [Live demo](https://asterquire.pages.dev/)

Asterquire Studio is the dedicated desktop editor for [Asterquire Theme](https://github.com/r3xdj/astro-theme-asterquire). It opens sites built with this theme only. Write a post beside its Astro preview, drag photos into the text and arrange the same stories into several books. Site articles and media stay in your site folder.

![Writing desk](docs/guide/desk-en.png)

## Download and install

**[v0.3.2-beta](https://github.com/r3xdj/asterquire-studio/releases/tag/v0.3.2-beta)** · Choose one installer. [Verify the file](#verify-the-file) before running the steps below in your download folder. Already installed? Go to [first launch](#first-launch) or [create or connect a site](#create-or-connect-a-site).

| Platform | Download | Install and launch |
| --- | --- | --- |
| Windows x64 | [Setup.exe](https://github.com/r3xdj/asterquire-studio/releases/download/v0.3.2-beta/Asterquire-Studio-0.3.2-beta-windows-x64-setup.exe) | Run the installer, then open Studio from the Start menu. |
| macOS · Apple Silicon | [DMG](https://github.com/r3xdj/asterquire-studio/releases/download/v0.3.2-beta/Asterquire-Studio-0.3.2-beta-macos-arm64.dmg) | Open the DMG, drag Studio to Applications, eject the image and launch Studio from Applications. |
| Arch / CachyOS | [pkg.tar.zst](https://github.com/r3xdj/asterquire-studio/releases/download/v0.3.2-beta/Asterquire-Studio-0.3.2-beta-linux-x64.pkg.tar.zst) | `sudo pacman -U ./Asterquire-Studio-0.3.2-beta-linux-x64.pkg.tar.zst` |
| Debian / Ubuntu | [DEB](https://github.com/r3xdj/asterquire-studio/releases/download/v0.3.2-beta/Asterquire-Studio-0.3.2-beta-linux-x64.deb) | `sudo apt install ./Asterquire-Studio-0.3.2-beta-linux-x64.deb` |
| Fedora | [RPM](https://github.com/r3xdj/asterquire-studio/releases/download/v0.3.2-beta/Asterquire-Studio-0.3.2-beta-linux-x64.rpm) | `sudo dnf install ./Asterquire-Studio-0.3.2-beta-linux-x64.rpm` |
| Other Linux x64 | [AppImage](https://github.com/r3xdj/asterquire-studio/releases/download/v0.3.2-beta/Asterquire-Studio-0.3.2-beta-linux-x64.AppImage) | `chmod +x ./Asterquire-Studio-0.3.2-beta-linux-x64.AppImage` then `./Asterquire-Studio-0.3.2-beta-linux-x64.AppImage` |

### Verify the file

Get the checksum list for your platform ([Windows](https://github.com/r3xdj/asterquire-studio/releases/download/v0.3.2-beta/SHA256SUMS-windows-x64.txt) · [macOS](https://github.com/r3xdj/asterquire-studio/releases/download/v0.3.2-beta/SHA256SUMS-macos-arm64.txt) · [Linux](https://github.com/r3xdj/asterquire-studio/releases/download/v0.3.2-beta/SHA256SUMS-linux-x64.txt)). In your download folder, run the command below and compare its full hash with the line for the **same filename**. You only need one installer. Skip the update JSON files.

| Platform | Checksum command |
| --- | --- |
| Windows PowerShell | `(Get-FileHash .\Asterquire-Studio-0.3.2-beta-windows-x64-setup.exe -Algorithm SHA256).Hash` |
| macOS | `shasum -a 256 Asterquire-Studio-0.3.2-beta-macos-arm64.dmg` |
| Linux x64 | `sha256sum Asterquire-Studio-0.3.2-beta-linux-x64.*` |

The Windows installer is unsigned. The Mac app is ad hoc signed and has no Apple notarization. If macOS cannot verify the developer, confirm the source and checksum before following the [Mac first-launch guide](docs/MACOS.md#install-and-open-a-dmg). Stop if the checksum differs, the source is unknown or your OS reports damage or malware.

## First launch

You need an internet connection and a GitHub account for the first launch, even for a local site. Stay signed in with that account to write through a temporary outage. Asterquire Cloud sync is optional.

**Check your tools.** Run `node -v` to confirm Node.js 24.24.0 or a newer 24.x. Check that `npm -v` and `git --version` work. Install only missing tools, then restart your terminal and Studio.

- **Windows** — Install [Node.js 24 with npm](https://nodejs.org/en/download/archive/v24.24.0). Run `winget install --exact --id Git.Git` in PowerShell. If PowerShell blocks `npm`, use `npm.cmd`.
- **Mac** — With Homebrew, run `brew install node@24 git`, then `export PATH="$(brew --prefix node@24)/bin:$PATH"`. [Mac tool setup](docs/MACOS.md#tools)
- **Linux** — Run the install command in your download folder. Native packages require Git and npm. On Arch or CachyOS, use `sudo pacman -S --needed git nodejs-lts-krypton npm`. On other distributions, check [Node.js 24](https://nodejs.org/en/download/archive/v24.24.0). Open native packages from the application menu. Direct AppImage mounting requires FUSE.

**Sign in with GitHub App** to skip the terminal setup below. [Install Asterquire Studio](https://github.com/apps/asterquire-studio/installations/new) for your private site, choose **GitHub App** in Studio and enter the code on GitHub. Git is still required. [How to connect a private site and Cloud](docs/README.md#github-app)

**Using Git + gh instead?** Install [GitHub CLI](https://cli.github.com/) and check your Git identity and sign-in.

```sh
git config --global --get user.name
git config --global --get user.email
gh auth status --hostname github.com
```

If everything is set, skip the next commands. Run only the ones you need, replacing the example name and email with your own. Global Git settings affect other repositories under your account. Follow the sign-in prompts, then select **Check again** in Studio.

```sh
git config --global user.name "Your name"
git config --global user.email "you@example.com"
gh auth login --hostname github.com
```

## Create or connect a site

**Already have an Asterquire site?** Open the site folder or download your private site from GitHub. Click **Inspect** and then **Install preview dependencies**. Confirm only for a trusted site. Studio runs `npm ci --include=optional` and checks the result. Studio supports Theme 0.1.x and 0.2.x starting with 0.1.0-beta. [Compatibility table](docs/README.md#compatibility-updates-and-removal)

**New site?** Run these commands in a writable parent folder for an English example site. For a blank site, append `--blank` to the `create.mjs` command. Both options create a new `my-site` folder.

```sh
git clone --depth 1 --branch v0.2.1-beta https://github.com/r3xdj/astro-theme-asterquire.git
cd astro-theme-asterquire
node scripts/create.mjs ../my-site --lang en
cd ../my-site
npm ci --include=optional
```

In Studio, choose **English** if needed. Under **Connect a Blog**, select **`my-site`** and click **Inspect**. Review the path and scripts. For a trusted site, allow editing and running scripts, then click **Enter Studio**. Leave trust unchecked for **Open read-only**. Back up `my-site` to keep your articles and media.

<details>
<summary>For developers · Run Studio from source</summary>

Skip this if you installed the desktop app. Run these commands outside your site folder. On subsequent launches, run `npm start` in `asterquire-studio`.

```sh
git clone --branch v0.3.2-beta https://github.com/r3xdj/asterquire-studio.git
cd asterquire-studio
npm ci --include=optional
node node_modules/electron/install.js
npm start
```

</details>

## Write a post

Press Ctrl+N, enter a title and check the slug, for example `night-walk`. Choose **Draft**. **Category path is required** even on an empty site. Choose an existing category or type `Notes`, then click **Create draft**.

Drag in a photo, type `/` to insert a block or `@` to link another post. Save with Ctrl+S. In the preview pane select **Include drafts** and **Start live preview**. Press Ctrl+K to find a command.

![Editing an article beside its live preview](docs/guide/write-en.png)

Try the library editor to collect posts into a book and export EPUB or PDF. The example site's Observatory (觀測站) is a standalone HTML page set in a fictional location.

**Prefer to keep a draft off Git entirely?** Open [Git → Local drafts](docs/README.md#local-drafts). Save the title and Markdown in Studio’s local profile, outside the site. The text is unencrypted. Back it up separately.

Ctrl-click a link (⌘-click on macOS) to follow an article or heading, preview an image or open a website in your browser. The footer shows whether this file still needs saving, committing or pushing. Studio remembers where you left off on this computer.

## Make the site yours

Use **Skills & interests** to edit your profile. Pick from 58 skill and tool icons and 31 field icons, or use an image of your own. Open the visual designer to compare phone and desktop layouts. Set the public URL and base path in `src/lib/services.json` before publishing.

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

Before pushing, Studio checks the committed references. Click a result to open the exact line. If Studio suggests a replacement, compare it with the original, apply it in the editor and commit the fix. [Reference checks and Linux keyrings](docs/README.md#before-you-push)

## Contributing

Run `npm run check` and `npm test` before opening a pull request. See the [test guide](docs/README.md#development-tests-and-contributions). For [bug reports](https://github.com/r3xdj/asterquire-studio/issues), include your OS, version and steps to reproduce. Leave out private files and credentials.

Designed and developed by [r3xdj](https://github.com/r3xdj) with OpenAI Codex. [MIT license](LICENSE) · [Credits and third-party licenses](CREDITS.md)
