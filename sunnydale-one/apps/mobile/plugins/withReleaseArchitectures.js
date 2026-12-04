const { withGradleProperties } = require('@expo/config-plugins');

// Which CPU architectures go into a release build.
//
// The Expo template ships all four: arm64-v8a, armeabi-v7a, x86 and x86_64.
// The last two exist only for the desktop emulator and cost 41 MB of the 99 MB
// APK - code no phone in a school will ever execute. Parents install this over
// mobile data, so that is the difference between a download people finish and
// one they abandon.
//
// Both real architectures are kept. armeabi-v7a is the 32-bit ABI on older and
// cheaper Android handsets, which a school roll-out certainly includes.
//
// Play Store is unaffected: an uploaded .aab is split by the store per device,
// so the extra ABIs never reach a Play install either.
//
// This lives in a config plugin because `expo prebuild --clean` regenerates
// android/ wholesale and would silently restore the four-ABI default. Hand
// editing gradle.properties would not survive.

const RELEASE_ARCHITECTURES = 'arm64-v8a,armeabi-v7a';

const withReleaseArchitectures = (config) =>
  withGradleProperties(config, (mod) => {
    const properties = mod.modResults;

    // Drop any inherited entry so repeated prebuilds cannot stack duplicates.
    for (let i = properties.length - 1; i >= 0; i--) {
      if (properties[i].type === 'property' && properties[i].key === 'reactNativeArchitectures') {
        properties.splice(i, 1);
      }
    }

    properties.push({
      type: 'property',
      key: 'reactNativeArchitectures',
      value: RELEASE_ARCHITECTURES,
    });

    return mod;
  });

module.exports = withReleaseArchitectures;
module.exports.RELEASE_ARCHITECTURES = RELEASE_ARCHITECTURES;