import Foundation

/// Widget text in the MoodPals language picked on the iPhone (the watch app saves it to the App Group).
/// Widget names in the watch-face gallery follow the watch's own language. Spanish is in es.lproj/Localizable.strings.
func CL(_ key: String) -> String {
    let code = UserDefaults(suiteName: "group.com.superdotspals.wellnest.watch")?.string(forKey: "moodpals.lang")
        ?? Bundle.main.preferredLocalizations.first ?? "en"
    guard code != "en", let path = Bundle.main.path(forResource: code, ofType: "lproj"), let bundle = Bundle(path: path) else { return key }
    return bundle.localizedString(forKey: key, value: key, table: nil)
}

func CL(_ key: String, _ args: CVarArg...) -> String { String(format: CL(key), arguments: args) }
