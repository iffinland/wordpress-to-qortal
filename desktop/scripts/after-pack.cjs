'use strict';
const path = require('node:path');
const { flipFuses, FuseVersion, FuseV1Options } = require('@electron/fuses');

/**
 * Apply Electron fuses after packing.
 *
 * RunAsNode stays enabled because the engine host is spawned with
 * ELECTRON_RUN_AS_NODE=1. Node CLI inspect arguments and NODE_OPTIONS are
 * disabled, cookies are encrypted, and the app must load from app.asar.
 */
module.exports = async function afterPack(context) {
  const windows = context.electronPlatformName === 'win32';
  const mac = context.electronPlatformName === 'darwin';
  const executableName = mac
    ? context.packager.appInfo.productFilename + '.app'
    : windows
    ? (context.packager.config.win?.executableName || 'qortal-migration-studio') + '.exe'
    : context.packager.config.linux?.executableName || 'qortal-migration-studio';
  const executable = path.join(context.appOutDir, executableName);
  await flipFuses(executable, {
    version: FuseVersion.V1,
    resetAdHocDarwinSignature: mac,
    [FuseV1Options.RunAsNode]: true,
    // On macOS this would use a Keychain item bound to the app's signature,
    // which differs in every version without an Apple certificate. Sign-in
    // cookies live only in memory.
    [FuseV1Options.EnableCookieEncryption]: !mac,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    // Linux builds do not embed asar integrity metadata into the
    // executable; enabling this fuse makes the packaged renderer unloadable.
    [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: false,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
    [FuseV1Options.LoadBrowserProcessSpecificV8Snapshot]: false,
    // Required for file:// loading of the packaged renderer from app.asar.
    [FuseV1Options.GrantFileProtocolExtraPrivileges]: true
  });
  console.log('electron fuses applied to ' + executable);
};
