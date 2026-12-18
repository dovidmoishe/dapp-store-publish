export interface ApkInfo {
  packageName: string;
  versionCode: number;
  versionName: string;
  /** The manifest sets android:debuggable (a debug build). */
  debuggable: boolean;
}

// Google Play's ceiling for versionCode; Android itself stores it as an int.
export const MAX_VERSION_CODE = 2_100_000_000;

/** Parses the first line of `aapt2 dump badging <apk>`. */
export function parseBadging(output: string): ApkInfo {
  const line = output.split(/\r?\n/).find((l) => l.startsWith('package:'));
  if (!line) {
    throw new Error('aapt2 output has no `package:` line; is this an APK?');
  }
  const field = (name: string) => new RegExp(`\\b${name}='([^']*)'`).exec(line)?.[1];

  const packageName = field('name');
  const versionCodeRaw = field('versionCode');
  if (!packageName) throw new Error('The APK has no package name.');
  if (!versionCodeRaw || !/^\d+$/.test(versionCodeRaw)) {
    throw new Error(`The APK has no numeric versionCode (got "${versionCodeRaw ?? ''}").`);
  }
  return {
    packageName,
    versionCode: Number(versionCodeRaw),
    versionName: field('versionName') ?? '',
    debuggable: /^application-debuggable\s*$/m.test(output),
  };
}

export interface VersionCheck {
  errors: string[];
  warnings: string[];
}

/** Extracts the dotted version from a tag such as `v1.4.0` or `mobile-v1.4.0`. */
export function versionFromTag(tag: string): string | undefined {
  return /(\d+(?:\.\d+)+)/.exec(tag)?.[1];
}

export function checkVersion(
  apk: ApkInfo,
  context: { previousVersionCode?: number; tag?: string },
): VersionCheck {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (apk.versionCode < 1 || apk.versionCode > MAX_VERSION_CODE) {
    errors.push(`versionCode ${apk.versionCode} is outside 1..${MAX_VERSION_CODE}.`);
  }
  if (context.previousVersionCode !== undefined && apk.versionCode <= context.previousVersionCode) {
    errors.push(
      `versionCode ${apk.versionCode} has not gone up: the previous release is ${context.previousVersionCode}. ` +
        'Bump versionCode in your build (for Expo, android.versionCode in app.json/app.config) and rebuild.',
    );
  }
  if (apk.debuggable) {
    errors.push('The APK is a debug build (android:debuggable is set). Submit a release build.');
  }
  if (apk.versionName === '') {
    warnings.push('The APK has no versionName.');
  }

  const tagVersion = context.tag ? versionFromTag(context.tag) : undefined;
  if (tagVersion && apk.versionName !== '' && !apk.versionName.startsWith(tagVersion)) {
    warnings.push(
      `Release tag ${context.tag} does not match the APK versionName ${apk.versionName}. Check that the right APK was built.`,
    );
  }
  return { errors, warnings };
}
