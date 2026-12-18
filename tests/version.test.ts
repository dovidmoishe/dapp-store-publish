import { describe, expect, it } from 'vitest';

import { checkVersion, parseBadging, versionFromTag } from '../src/version.js';

const BADGING = `package: name='finance.example.mobile' versionCode='42' versionName='1.4.0' platformBuildVersionName='15' platformBuildVersionCode='35' compileSdkVersion='35' compileSdkVersionCodename='15'
sdkVersion:'24'
targetSdkVersion:'35'
application-label:'Example'`;

describe('parseBadging', () => {
  it('reads package, versionCode and versionName', () => {
    expect(parseBadging(BADGING)).toEqual({
      packageName: 'finance.example.mobile',
      versionCode: 42,
      versionName: '1.4.0',
      debuggable: false,
    });
  });

  it('allows a missing versionName', () => {
    expect(parseBadging("package: name='a.b' versionCode='3'")).toEqual({
      packageName: 'a.b',
      versionCode: 3,
      versionName: '',
      debuggable: false,
    });
  });

  it('spots a debuggable build', () => {
    expect(parseBadging(`${BADGING}\napplication-debuggable`).debuggable).toBe(true);
  });

  it('does not confuse platformBuildVersionName with versionName', () => {
    expect(parseBadging("package: name='a.b' versionCode='3' platformBuildVersionName='15'").versionName).toBe('');
  });

  it('fails on output that is not an APK', () => {
    expect(() => parseBadging('ERROR: dump failed')).toThrow(/package/);
    expect(() => parseBadging("package: name='a.b' versionName='1'")).toThrow(/versionCode/);
  });
});

describe('versionFromTag', () => {
  it.each([
    ['v1.4.0', '1.4.0'],
    ['1.4', '1.4'],
    ['mobile-v2.0.1-beta.1', '2.0.1'],
    ['release', undefined],
  ])('%s -> %s', (tag, expected) => {
    expect(versionFromTag(tag)).toBe(expected);
  });
});

describe('checkVersion', () => {
  const apk = { packageName: 'a.b', versionCode: 42, versionName: '1.4.0', debuggable: false };

  it('passes a clean bump', () => {
    expect(checkVersion(apk, { previousVersionCode: 41, tag: 'v1.4.0' })).toEqual({ errors: [], warnings: [] });
  });

  it('fails when versionCode has not gone up', () => {
    expect(checkVersion(apk, { previousVersionCode: 42 }).errors[0]).toMatch(/has not gone up/);
    expect(checkVersion(apk, { previousVersionCode: 50 }).errors[0]).toMatch(/previous release is 50/);
  });

  it('fails outside the valid range', () => {
    expect(checkVersion({ ...apk, versionCode: 0 }, {}).errors).toHaveLength(1);
    expect(checkVersion({ ...apk, versionCode: 2_100_000_001 }, {}).errors).toHaveLength(1);
  });

  it('fails a debug build', () => {
    expect(checkVersion({ ...apk, debuggable: true }, {}).errors[0]).toMatch(/debug build/);
  });

  it('warns when the tag and versionName disagree', () => {
    expect(checkVersion(apk, { tag: 'v1.5.0' }).warnings[0]).toMatch(/does not match/);
    expect(checkVersion({ ...apk, versionName: '1.4.0-rc1' }, { tag: 'v1.4.0' }).warnings).toEqual([]);
    expect(checkVersion(apk, { tag: 'nightly' }).warnings).toEqual([]);
  });
});
