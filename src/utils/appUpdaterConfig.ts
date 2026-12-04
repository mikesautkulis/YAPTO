export interface AppUpdaterConfig {
  id: string;
  url: string;
  author: string;
  name: string;
  includePrereleases: boolean;
  fallbackToOlderReleases: boolean;
  filterApksByRegEx: string;
  versionDetection: string;
  exemptFromBackgroundUpdates: boolean;
  skipUpdateNotifications: boolean;
}

export const APP_UPDATER_APK_FILTER_REGEX = '^YAPTO-.*\\.apk$';

export function buildAppUpdaterConfig(owner: string, repo: string): AppUpdaterConfig {
  const cleanOwner = owner.trim() || 'username';
  const cleanRepo = repo.trim() || 'yapto';
  return {
    id: 'app.yapto.notes',
    url: `https://github.com/${cleanOwner}/${cleanRepo}`,
    author: cleanOwner,
    name: 'YAPTO',
    includePrereleases: true,
    fallbackToOlderReleases: false,
    filterApksByRegEx: APP_UPDATER_APK_FILTER_REGEX,
    versionDetection: 'standard',
    exemptFromBackgroundUpdates: false,
    skipUpdateNotifications: false,
  };
}

export function formatAppUpdaterConfigJson(owner: string, repo: string): string {
  return JSON.stringify(buildAppUpdaterConfig(owner, repo), null, 2);
}

export function resolvePreReleaseTag(packageVersion: string, runNumber: number | string): string {
  const cleanVersion = packageVersion.trim().replace(/^v/i, '') || '1.0.0';
  const cleanRun = String(runNumber).trim() || '1';
  return `v${cleanVersion}-pre.${cleanRun}`;
}

export function resolvePreReleaseApkName(
  packageVersion: string,
  runNumber: number | string
): string {
  const cleanVersion = packageVersion.trim().replace(/^v/i, '') || '1.0.0';
  const cleanRun = String(runNumber).trim() || '1';
  return `YAPTO-v${cleanVersion}-pre.${cleanRun}.apk`;
}
