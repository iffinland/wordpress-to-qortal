# Install Qortal Migration Studio on a Mac

Qortal Migration Studio for macOS needs no Node.js, npm, Git or other tools. It
is the same application as on Linux and Windows.

> **Only for Macs with Apple Silicon (M1 or newer).** To check, open the Apple
> menu → **About This Mac**. If it shows **Chip: Apple M…**, the app works on
> your Mac. If it shows **Processor: Intel**, there is no version for it. You
> need macOS 13 (Ventura) or newer.

> **This app is not notarized by Apple.** Qortal Migration Studio is a free,
> open-source project and does not buy an Apple certificate. macOS therefore
> blocks the first start, and you allow the app once with **Open Anyway**
> (step 4). Check the SHA-256 first (step 2) to confirm that the file is the
> published release.

This is the first macOS version. It passed automated tests on macOS 15, but has
not yet been used for a whole migration. Please report anything that does not work.

## 1. Download

The current macOS version is Desktop **0.8.0-beta.14** in the GitHub bundle release
[**v0.8.0-beta.13**](https://github.com/iffinland/wordpress-to-qortal/releases/tag/v0.8.0-beta.13).
The newer bundle v0.8.0-beta.14 has files for Linux and Windows only.

> **If your Mac is set to a time zone in the Americas,** this version stops
> with "date not in range 1980-2099" when it prepares a package. Until a newer
> macOS version is released: close QMS, set the time zone of the Mac to London in
> **System Settings → General → Date & Time**, open QMS and choose **Continue
> saved work**. You can change the time zone back when the migration is finished.

Download two files:

- [`qortal-migration-studio-0.8.0-beta.14-mac-arm64.dmg`](https://github.com/iffinland/wordpress-to-qortal/releases/download/v0.8.0-beta.13/qortal-migration-studio-0.8.0-beta.14-mac-arm64.dmg): the app.
- [`SHA256SUMS`](https://github.com/iffinland/wordpress-to-qortal/releases/download/v0.8.0-beta.13/SHA256SUMS): the list of checksums.

The same app is also available as a ZIP,
[`qortal-migration-studio-0.8.0-beta.14-mac-arm64.zip`](https://github.com/iffinland/wordpress-to-qortal/releases/download/v0.8.0-beta.13/qortal-migration-studio-0.8.0-beta.14-mac-arm64.zip).

## 2. Check the download

Open **Terminal** and run:

~~~bash
shasum -a 256 ~/Downloads/qortal-migration-studio-0.8.0-beta.14-mac-arm64.dmg
~~~

Compare the result with the line for the same file in `SHA256SUMS`. The two
values must match exactly. If they do not match, delete the file and download it
again.

## 3. Install

Double-click the DMG and drag **Qortal Migration Studio** onto **Applications**.
With the ZIP, double-click it and move the app to **Applications**.

## 4. Allow the app once

1. Open **Qortal Migration Studio** from Applications. macOS says that it cannot
   check the app. Choose **Done** (not **Move to Trash**).
2. Open **System Settings → Privacy & Security** and scroll down to the message
   about Qortal Migration Studio.
3. Choose **Open Anyway**, confirm, and enter your Mac password.

After that the app opens normally. macOS asks again after each update.

## 5. First start

The app asks once where to save your project files and suggests
`Documents/Qortal Migration Studio`. Choose **Use this folder**, or choose
**Choose another folder…** to pick a different one. The publication package that
you open in Migration Publisher is saved there, one folder per website. macOS may
ask whether the app may use your Documents folder or find devices on your local
network; allow the second one only if your Qortal node runs on another computer.

When you sign in to a private website, the sign-in window's actions are in the
menu bar at the top of the screen.

## Where your data lives

| Data | Location |
| --- | --- |
| Project files you need: publication packages (ZIP) and support files | The project files folder you chose; default `Documents/Qortal Migration Studio` |
| Internal project data: projects, media, handoffs, history | `~/Library/Application Support/qortal-migration-studio` |
| Settings and remembered WordPress passwords | `~/Library/Application Support/Qortal Migration Studio` |

Remembered WordPress passwords are encrypted, and the key is in your macOS
Keychain. They are never stored as plain text.

## Update

Quit the app, then replace it in **Applications** with the new version. Repeat
step 4 once. Your projects, settings and project files are kept. The app's
**Updates** button names the new ZIP and its SHA-256; the DMG is on the same
release page.

## Uninstall

Move the app from **Applications** to the Trash. Your projects and project files
stay. To delete everything, also delete the folders listed under "Where your data
lives".
