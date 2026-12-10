/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = {
  type: 'watch',
  name: 'SuperdotsWatch',
  displayName: 'MoodPals',
  // Keep the watch app embedded in the existing MoodPals iOS bundle.
  bundleIdentifier: '.watchkitapp',
  deploymentTarget: '10.0',
  frameworks: ['SwiftUI', 'Security', 'HealthKit', 'WidgetKit', 'WatchConnectivity', 'UserNotifications', 'CoreLocation'],
  // Sets ASSETCATALOG_COMPILER_APPICON_NAME so the watch icon is compiled; without it watch notifications show a blank icon.
  icon: '../../assets/watch-icon.png',
  entitlements: {
    'com.apple.developer.healthkit': true,
    'com.apple.developer.healthkit.access': [],
    'com.apple.developer.healthkit.background-delivery': true,
    // Shared with the MoodPalsStressComplication watch-face widget.
    'com.apple.security.application-groups': ['group.com.superdotspals.wellnest.watch'],
  },
  // Keep Info.plist in sync: apple-targets preserves the existing file as-is.
  // Independent install does not remove the iPhone companion relationship.
  infoPlist: {
    CFBundleIconName: 'AppIcon',
    CFBundleLocalizations: ['en', 'es'],
    WKRunsIndependentlyOfCompanionApp: true,
    CFBundleURLTypes: [{ CFBundleURLSchemes: ['moodpals-watch'] }],
    NSLocationWhenInUseUsageDescription: "MoodPals shares this watch's location with the family member who set it up, only when you open the app or set a mood.",
  },
};
