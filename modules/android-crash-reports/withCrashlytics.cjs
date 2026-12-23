const { AndroidConfig, withAndroidManifest, withAppBuildGradle, withProjectBuildGradle } = require('expo/config-plugins');

module.exports = function withCrashlytics(config) {
  config = withProjectBuildGradle(config, mod => {
    const dependency = "classpath('com.google.firebase:firebase-crashlytics-gradle:3.0.8')";
    if (!mod.modResults.contents.includes('com.google.firebase:firebase-crashlytics-gradle')) {
      mod.modResults.contents = mod.modResults.contents.replace(/(dependencies\s*\{)/, `$1\n    ${dependency}`);
    }
    return mod;
  });
  config = withAppBuildGradle(config, mod => {
    const plugin = "apply plugin: 'com.google.firebase.crashlytics'";
    if (!mod.modResults.contents.includes(plugin))mod.modResults.contents += `\n${plugin}\n`;
    return mod;
  });
  return withAndroidManifest(config, mod => {
    const main = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);
    AndroidConfig.Manifest.addMetaDataItemToMainApplication(main, 'firebase_crashlytics_collection_enabled', 'false');
    return mod;
  });
};
