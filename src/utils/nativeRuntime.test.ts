import test from 'node:test';
import assert from 'node:assert/strict';
import { isGitHubPagesHost, isPhoneFrameSupported } from './nativeRuntime';

test('isGitHubPagesHost identifies github.io hostnames accurately', () => {
  assert.equal(isGitHubPagesHost('example.github.io'), true);
  assert.equal(isGitHubPagesHost('GITHUB.IO'), true);
  assert.equal(isGitHubPagesHost('localhost'), false);
  assert.equal(isGitHubPagesHost('ais-dev-preview.run.app'), false);
  assert.equal(isGitHubPagesHost(''), false);
});

test('isPhoneFrameSupported hides Phone Frame on APK and GitHub Pages while allowing dev preview', () => {
  assert.equal(
    isPhoneFrameSupported({
      isNativeAndroid: true,
      disablePhoneFrameEnv: '',
      hostname: 'localhost',
    }),
    false
  );
  assert.equal(
    isPhoneFrameSupported({
      isNativeAndroid: false,
      disablePhoneFrameEnv: 'true',
      hostname: 'localhost',
    }),
    false
  );
  assert.equal(
    isPhoneFrameSupported({
      isNativeAndroid: false,
      disablePhoneFrameEnv: '1',
      hostname: 'localhost',
    }),
    false
  );
  assert.equal(
    isPhoneFrameSupported({
      isNativeAndroid: false,
      disablePhoneFrameEnv: '',
      hostname: 'user.github.io',
    }),
    false
  );
  assert.equal(
    isPhoneFrameSupported({
      isNativeAndroid: false,
      disablePhoneFrameEnv: '',
      hostname: 'localhost',
    }),
    true
  );
  assert.equal(
    isPhoneFrameSupported({
      isNativeAndroid: false,
      disablePhoneFrameEnv: 'false',
      hostname: 'ais-dev-example.run.app',
    }),
    true
  );
});
