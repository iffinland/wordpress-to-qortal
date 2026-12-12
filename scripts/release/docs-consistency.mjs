/**
 * Focused documentation consistency checks for active release instructions.
 *
 * Only active sections are checked. Historical release notes, historical
 * changelog entries and later historical-example sections are not rejected.
 */
function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function expectedArtifactNames(release) {
  return {
    desktop: 'qortal-migration-studio_' + release.components.desktop.version + '_amd64.deb',
    publisher: 'qortal-migration-publisher-v' + release.components.publisher.version + '.zip',
    cms: 'qortal-migration-generic-cms-v' + release.components.cms.version + '.zip'
  };
}

export function appImageArtifactName(release) {
  if (!Array.isArray(release.linuxPackages) || !release.linuxPackages.includes('appimage')) return null;
  return 'qortal-migration-studio-' + release.components.desktop.version + '-x86_64.AppImage';
}

export function windowsArtifactNames(release) {
  if (!Array.isArray(release.desktopPlatforms) || !release.desktopPlatforms.includes('win-x64')) return null;
  const version = release.components.desktop.version;
  return {
    setup: 'qortal-migration-studio-' + version + '-setup-x64.exe',
    zip: 'qortal-migration-studio-' + version + '-win-x64.zip'
  };
}

export function macArtifactNames(release) {
  if (!Array.isArray(release.desktopPlatforms) || !release.desktopPlatforms.includes('mac-arm64')) return null;
  const version = release.components.desktop.version;
  return {
    dmg: 'qortal-migration-studio-' + version + '-mac-arm64.dmg',
    zip: 'qortal-migration-studio-' + version + '-mac-arm64.zip'
  };
}

export function evaluateActiveDocs({
  release,
  changelog = '',
  readme = '',
  quickstart = '',
  install = '',
  installWindows = '',
  installMac = '',
  manifest = null,
  componentManifests = {},
  strictManifest = false
}) {
  const errors = [];
  const version = release.version;
  const tag = release.releaseTag;
  const desktopTag = release.componentReleases?.desktop?.tag || tag;
  const names = expectedArtifactNames(release);

  if (!new RegExp('^##\\s+' + escapeRegExp(version) + '(?:\\s|$)', 'm').test(changelog)) {
    errors.push('CHANGELOG.md has no active heading for ' + version + '.');
  }

  const downloadSection = (readme.match(/## Download [^\n]*\n[\s\S]*?(?=\n## )/) || [''])[0];
  if (!downloadSection) {
    errors.push('README.md has no active Download section.');
  } else {
    for (const [kind, name] of Object.entries(names)) {
      const componentTag = release.componentReleases?.[kind]?.tag || tag;
      if (!downloadSection.includes('/download/' + componentTag + '/' + name)) {
        errors.push('README.md ' + kind + ' download does not point at ' + componentTag + '/' + name + '.');
      }
    }
  }

  const appImage = appImageArtifactName(release);
  if (appImage) {
    if (!downloadSection.includes('/download/' + desktopTag + '/' + appImage)) {
      errors.push('README.md AppImage download does not point at ' + desktopTag + '/' + appImage + '.');
    }
    if (!install.includes('/download/' + desktopTag + '/' + appImage)) {
      errors.push('INSTALL-LINUX.md AppImage download does not point at ' + desktopTag + '/' + appImage + '.');
    }
  }

  const windows = windowsArtifactNames(release);
  if (windows) {
    for (const name of Object.values(windows)) {
      if (!downloadSection.includes('/download/' + desktopTag + '/' + name)) {
        errors.push('README.md Windows download does not point at ' + desktopTag + '/' + name + '.');
      }
    }
    if (!/not code-signed|unsigned/i.test(downloadSection)) {
      errors.push('README.md Download section does not say the Windows files are not code-signed.');
    }
    const windowsActive = installWindows.split('\n').slice(0, 60).join('\n');
    for (const value of [windows.setup, windows.zip, desktopTag]) {
      if (!windowsActive.includes(value)) errors.push('INSTALL-WINDOWS.md instructions do not name ' + value + '.');
    }
    if (!/not code-signed|unsigned/i.test(windowsActive)) {
      errors.push('INSTALL-WINDOWS.md does not say the Windows files are not code-signed.');
    }
  }

  const mac = macArtifactNames(release);
  if (mac) {
    for (const name of Object.values(mac)) {
      if (!downloadSection.includes('/download/' + desktopTag + '/' + name)) {
        errors.push('README.md macOS download does not point at ' + desktopTag + '/' + name + '.');
      }
    }
    const macActive = installMac.split('\n').slice(0, 60).join('\n');
    for (const value of [mac.dmg, mac.zip, desktopTag]) {
      if (!macActive.includes(value)) errors.push('INSTALL-MACOS.md instructions do not name ' + value + '.');
    }
    // Without these two facts a Mac user cannot pick the right file or open it.
    for (const [label, text] of [['README.md Download section', downloadSection], ['INSTALL-MACOS.md', macActive]]) {
      if (!/not notarized/i.test(text)) errors.push(label + ' does not say the macOS files are not notarized.');
      if (!/Open Anyway/.test(text)) errors.push(label + ' does not say how to open the macOS app (Open Anyway).');
      if (!/Apple Silicon/.test(text)) errors.push(label + ' does not say the macOS app is for Apple Silicon.');
    }
  }

  // Label/URL agreement for a release-page link. Use plain string scanning so
  // nested parentheses in a label cannot defeat the check.
  const tagUrl = 'https://github.com/iffinland/wordpress-to-qortal/releases/tag/' + tag;
  let search = 0;
  while ((search = readme.indexOf(tagUrl, search)) !== -1) {
    const before = readme.slice(Math.max(0, search - 120), search);
    if (/beta\.1(?!\d)/.test(before.toLowerCase()) || before.toLowerCase().includes('rc.7')) {
      errors.push('README.md release-link label disagrees with URL tag ' + tag + '.');
    }
    search += tagUrl.length;
  }

  const quickStartActive = quickstart.split('\n').slice(0, 30).join('\n');
  if (!quickStartActive.includes('/download/' + desktopTag + '/' + names.desktop)) {
    errors.push('QUICKSTART.md primary desktop download does not point at ' + desktopTag + '/' + names.desktop + '.');
  }
  if (quickStartActive.toLowerCase().includes('rc.7')) {
    errors.push('QUICKSTART.md primary instructions still reference 0.8.0-rc.7.');
  }

  // Active installation text is the top of the document; later upgrade notes
  // may legitimately mention older releases.
  const installActive = install.split('\n').slice(0, 60).join('\n');
  if (installActive.toLowerCase().includes('rc.7')) {
    errors.push('INSTALL-LINUX.md still claims an rc.7 release is current.');
  }
  if (!installActive.includes(names.desktop)) {
    errors.push('INSTALL-LINUX.md instructions do not name the current desktop artifact ' + names.desktop + '.');
  }
  if (!installActive.includes(desktopTag)) {
    errors.push('INSTALL-LINUX.md instructions do not name the current Desktop release tag ' + desktopTag + '.');
  }

  if (strictManifest) {
    if (!manifest) errors.push('release manifest is missing while strict validation is required.');
    else if (manifest.version !== version) {
      errors.push('release manifest is stale: expected ' + version + ', found ' + manifest.version + '.');
    }
  }

  // A manifest from another release is ignored when strict validation is off;
  // checkInstallableArtifacts still verifies the current manifest at prepublish.
  if (manifest && manifest.version === version) {
    if (manifest.tag !== tag) errors.push('release manifest tag does not match ' + tag + '.');
    const byKind = Object.fromEntries((manifest.artifacts || []).map((entry) => [entry.kind, entry]));
    for (const [kind, name] of Object.entries(names)) {
      const override = release.componentReleases?.[kind];
      const separate = override && componentManifests[kind];
      if (override && (!separate || separate.tag !== override.tag || separate.version !== override.version || override.version !== release.components[kind].version)) {
        errors.push('component manifest is missing or mismatched for ' + kind + '.');
        continue;
      }
      const entry = separate ? separate.artifact : byKind[kind === 'desktop' ? 'deb' : kind];
      const component = release.components[kind];
      if (!entry) {
        errors.push('release manifest has no ' + kind + ' artifact.');
        continue;
      }
      if (entry.name !== name) errors.push('release manifest ' + kind + ' name does not match ' + name + '.');
      if (entry.componentVersion !== component.version) {
        errors.push('release manifest ' + kind + ' componentVersion does not match ' + component.version + '.');
      }
    }
    if (appImage && byKind.appimage?.name !== appImage) errors.push('release manifest appimage name does not match ' + appImage + '.');
    if (mac) {
      for (const [kind, name] of [['mac-dmg', mac.dmg], ['mac-zip', mac.zip]]) {
        if (byKind[kind]?.name !== name) errors.push('release manifest ' + kind + ' name does not match ' + name + '.');
      }
    }
    if (windows) {
      for (const [kind, name] of [['win-setup', windows.setup], ['win-zip', windows.zip]]) {
        if (byKind[kind]?.name !== name) errors.push('release manifest ' + kind + ' name does not match ' + name + '.');
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

/** Validate public links against the published snapshot while requiring explicit
 * instructions for a separately versioned, unpublished owner test build. This
 * does not change the release gates or permit publishing a dirty source tree. */
export function evaluateDevelopmentDocs(input) {
  const { release, publishedRelease, developmentNotes = '' } = input;
  const errors = [];
  const development = release.development;
  if (development?.status !== 'unpublished' || development.component !== 'desktop' || development.version !== release.components.desktop.version) errors.push('Development descriptor does not match the desktop component.');
  if (publishedRelease?.releaseTag !== release.releaseTag || publishedRelease?.version !== release.version) errors.push('Published snapshot must describe the current public bundle tag.');
  if (publishedRelease) errors.push(...evaluateActiveDocs({ ...input, release: publishedRelease }).errors);
  const artifact = expectedArtifactNames(release).desktop;
  for (const [label, text] of [['README.md', input.readme], ['QUICKSTART.md', input.quickstart], ['INSTALL-LINUX.md', input.install], ['development notes', developmentNotes]]) {
    if (!text?.includes(artifact) || !text.toLowerCase().includes('unpublished')) errors.push(label + ' must identify the unpublished desktop artifact ' + artifact + '.');
    if (text?.includes('/download/' + release.releaseTag + '/' + artifact)) errors.push(label + ' advertises an unpublished artifact as publicly downloadable.');
  }
  return { ok: errors.length === 0, errors };
}
