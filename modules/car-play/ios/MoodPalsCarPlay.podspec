Pod::Spec.new do |s|
  s.name           = 'MoodPalsCarPlay'
  s.version        = '1.0.0'
  s.summary        = 'MoodPals CarPlay voice-based conversation scene'
  s.description    = s.summary
  s.author         = 'MoodPals'
  s.homepage       = 'https://moodpals.com'
  s.license        = 'MIT'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.dependency 'Expo'
  s.dependency 'React-RCTAppDelegate'
  s.frameworks     = 'CarPlay'
  s.source_files   = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
