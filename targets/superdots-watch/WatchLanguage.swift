import Foundation
import WidgetKit

/// The iPhone sends its MoodPals language ("en" or "es"; Automatic is resolved from the iPhone's language).
/// watchOS reads AppleLanguages at launch, so a change shows the next time the Watch app opens.
/// Translations live in <lang>.lproj/Localizable.strings; English text is the key.
enum WatchLanguage {
    static let supported = ["en", "es"]
    static func apply(_ code: String) {
        guard supported.contains(code) else { return }
        // Widgets read it from the App Group so their text follows the language right away.
        let group = UserDefaults(suiteName: "group.com.superdotspals.wellnest.watch")
        if group?.string(forKey: "moodpals.lang") != code {
            group?.set(code, forKey: "moodpals.lang")
            WidgetCenter.shared.reloadAllTimelines()
        }
        let defaults = UserDefaults.standard
        guard defaults.string(forKey: "moodpals.lang") != code else { return }
        defaults.set(code, forKey: "moodpals.lang")
        defaults.set([code], forKey: "AppleLanguages")
    }
}

/// Localized text for values held in Strings (SwiftUI only localizes string literals by itself).
func L(_ key: String) -> String { NSLocalizedString(key, comment: "") }
