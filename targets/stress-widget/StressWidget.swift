import SwiftUI
import WidgetKit

private let appGroup = "group.com.superdotspals.wellnest"

struct StressSnapshot {
    var score: Int?
    var level: String
    var updated: Date?
    var energy: Int?
    var hrv: Int?

    // Written by the iPhone app (WidgetBridge.ts) after every Apple Health sync.
    static func load() -> StressSnapshot {
        // ExtensionStorage.set stores objects as JSON data.
        let defaults = UserDefaults(suiteName: appGroup)
        let values = (defaults?.data(forKey: "stressSnapshot")).flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }
            ?? defaults?.dictionary(forKey: "stressSnapshot") ?? [:]
        func int(_ key: String) -> Int? {
            let n = (values[key] as? NSNumber)?.intValue ?? Int(values[key] as? String ?? "")
            return (n ?? -1) >= 0 ? n : nil
        }
        let updated = int("updated").flatMap { $0 > 0 ? Date(timeIntervalSince1970: TimeInterval($0)) : nil }
        let fresh = updated.map { Date().timeIntervalSince($0) < 24 * 3600 } ?? false
        return StressSnapshot(score: fresh ? int("score") : nil, level: fresh ? (values["level"] as? String ?? "") : "",
                              updated: updated, energy: int("energy"), hrv: int("hrv"))
    }
}

func stressColor(_ score: Int?) -> Color {
    guard let s = score else { return .gray }
    if s < 35 { return Color(red: 0.30, green: 0.73, blue: 0.50) }
    if s < 60 { return Color(red: 0.54, green: 0.61, blue: 0.94) }
    if s < 80 { return Color(red: 0.95, green: 0.65, blue: 0.44) }
    return Color(red: 0.93, green: 0.44, blue: 0.53)
}

struct StressEntry: TimelineEntry {
    let date: Date
    let snapshot: StressSnapshot
}

struct StressProvider: TimelineProvider {
    func placeholder(in context: Context) -> StressEntry {
        StressEntry(date: .now, snapshot: StressSnapshot(score: 28, level: "Great", updated: .now, energy: 74, hrv: 52))
    }
    func getSnapshot(in context: Context, completion: @escaping (StressEntry) -> Void) {
        completion(context.isPreview ? placeholder(in: context) : StressEntry(date: .now, snapshot: .load()))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<StressEntry>) -> Void) {
        completion(Timeline(entries: [StressEntry(date: .now, snapshot: .load())], policy: .after(.now.addingTimeInterval(1800))))
    }
}

struct StressWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: StressEntry

    var body: some View {
        let snap = entry.snapshot
        let color = snap.score == nil ? palPurple : stressColor(snap.score)
        let level = snap.score == nil ? WL("Open MoodPals") : WL(snap.level)
        switch family {
        case .accessoryCircular:
            Gauge(value: Double(snap.score ?? 0), in: 0...100) { Image(systemName: "heart.fill") } currentValueLabel: { Text(snap.score.map(String.init) ?? "–") }
                .gaugeStyle(.accessoryCircular)
                .accessibilityLabel(snap.score.map { WL("Stress %ld, %@", $0, level) } ?? WL("Stress, open MoodPals to sync"))
        case .accessoryRectangular:
            VStack(alignment: .leading) {
                Text(WL("Stress")).font(.caption2).foregroundStyle(.secondary)
                Text(level).font(.headline)
                if let e = snap.energy { Text(WL("Energy %ld", e)).font(.caption2) }
            }
        default:
            // Text stays in the top-left; the MoodPal sits in the bottom-right below it, so they never overlap.
            GeometryReader { geo in
                let art = geo.size.height * (family == .systemMedium ? 1.05 : 0.64)
                ZStack(alignment: .topLeading) {
                    Image(palAsset(snap.level)).resizable().scaledToFit().frame(width: art, height: art)
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomTrailing).offset(x: 14, y: 14)
                        .accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(caption(snap)).font(.system(size: 12, weight: .semibold)).foregroundStyle(Color(red: 0.60, green: 0.58, blue: 0.68)).lineLimit(1).minimumScaleFactor(0.7)
                        Text(level).font(.system(size: snap.score == nil ? 20 : 28, weight: .heavy, design: .rounded)).foregroundStyle(color).lineLimit(1).minimumScaleFactor(0.6)
                        if family == .systemMedium, let e = snap.energy {
                            Text(WL("Energy %ld", e)).font(.system(size: 13, weight: .bold)).foregroundStyle(widgetGray).padding(.top, 4)
                        }
                    }
                    .frame(maxWidth: family == .systemMedium ? geo.size.width * 0.6 : .infinity, alignment: .leading)
                }
            }
        }
    }

    private func caption(_ s: StressSnapshot) -> String {
        let time = s.updated.map { $0.formatted(date: .omitted, time: .shortened) }
        switch (time, s.hrv) {
        case let (t?, h?): return WL("%@ · HRV %ld ms", t, h)
        case let (t?, nil): return t
        default: return WL("Stress")
        }
    }
}

struct StressWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MoodPalsStressWidget", provider: StressProvider()) { entry in
            StressWidgetView(entry: entry).containerBackground(LinearGradient(colors: [Color(red: 0.94, green: 0.91, blue: 1.0), Color(red: 0.98, green: 0.98, blue: 1.0)], startPoint: .topLeading, endPoint: .bottomTrailing), for: .widget)
        }
        .configurationDisplayName(WL("Latest stress"))
        .description(WL("Today's stress level from your Apple Health readings, with your MoodPal."))
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular])
    }
}
