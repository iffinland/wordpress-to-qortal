# Install Qortal Migration Studio on Windows

Qortal Migration Studio for Windows 10 and 11 (64-bit) needs no Node.js, npm,
Git or other tools. It is the same application as the Linux package.

> **This Windows app is not code-signed.**
> Qortal Migration Studio is a free, open-source project. It does not buy a
> code-signing certificate, so Windows cannot show a verified publisher. When you
> start the installer, Windows SmartScreen may say **"Windows protected your
> PC"** and **"Unknown publisher"**. That message is expected for this app. It
> does not mean the file is harmful. Check the file's SHA-256 checksum (step 2)
> to confirm that it is the published release, then continue.

## 1. Download

The current version is Desktop **0.8.0-beta.11** in the GitHub bundle release
[**v0.8.0-beta.10**](https://github.com/iffinland/wordpress-to-qortal/releases/tag/v0.8.0-beta.10).
It is unsigned. Download two files:

- [`qortal-migration-studio-0.8.0-beta.11-setup-x64.exe`](https://github.com/iffinland/wordpress-to-qortal/releases/download/v0.8.0-beta.10/qortal-migration-studio-0.8.0-beta.11-setup-x64.exe): the installer.
- [`SHA256SUMS`](https://github.com/iffinland/wordpress-to-qortal/releases/download/v0.8.0-beta.10/SHA256SUMS): the list of checksums.

A portable ZIP,
[`qortal-migration-studio-0.8.0-beta.11-win-x64.zip`](https://github.com/iffinland/wordpress-to-qortal/releases/download/v0.8.0-beta.10/qortal-migration-studio-0.8.0-beta.11-win-x64.zip),
is also available. It runs without installing: extract it and start
`qortal-migration-studio.exe`.

## 2. Check the download

Open **PowerShell** in your Downloads folder and run:

~~~powershell
Get-FileHash .\qortal-migration-studio-0.8.0-beta.11-setup-x64.exe -Algorithm SHA256
~~~

Compare the result with the line for the same file in `SHA256SUMS`. The two
values must match exactly. Upper or lower case does not matter. If they do not
match, delete the file and download it again.

## 3. Install

1. Double-click the setup file.
2. If SmartScreen shows **"Windows protected your PC"**, choose **More info**
   and then **Run anyway**. This appears because the app is not code-signed;
   see the note at the top.
3. The app installs for your Windows user, without administrator rights, and
   starts. It adds a desktop shortcut and a Start menu entry.

## 4. First start

The app asks once where to save your project files and suggests
`Documents\Qortal Migration Studio`. Choose **Use this folder**, or choose
**Choose another folder…** to pick a different one. The publication package that
you open in Migration Publisher is saved there, one folder per website.

## Where your data lives

| Data | Location |
| --- | --- |
| Project files you need: publication packages (ZIP) and support files | The project files folder you chose; default `Documents\Qortal Migration Studio` |
| Internal project data: projects, media, handoffs, history | `%LOCALAPPDATA%\qortal-migration-studio` |
| Settings and remembered WordPress passwords | `%APPDATA%\Qortal Migration Studio` |
| Program files | A folder under `%LOCALAPPDATA%\Programs` |

Remembered WordPress passwords are encrypted with Windows' own protection for
your user account (DPAPI). They are never stored as plain text.

## Update

Install the new setup file over the old version. Your projects, settings and
project files are kept.

The app's **Updates** button (**Update available** when there is one) names the new portable
ZIP and its SHA-256. If you use the installed version, download the new setup
file from the same release page instead. With the portable ZIP, extract the new
version to a new folder and delete the old folder; your data is not in it.

## Uninstall

Open **Settings → Apps**, find **Qortal Migration Studio** and choose
**Uninstall**. This removes the program but keeps your projects and project
files. To delete everything, also delete the folders listed under "Where your
data lives".
