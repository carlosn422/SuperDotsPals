import SwiftUI
import WidgetKit

// Icon-only watch-face shortcuts; tapping opens the watch app, which logs one tap (SuperdotsWatchApp.onOpenURL).
struct DrinkEntry: TimelineEntry { let date: Date }

struct DrinkProvider: TimelineProvider {
    func placeholder(in context: Context) -> DrinkEntry { DrinkEntry(date: .now) }
    func getSnapshot(in context: Context, completion: @escaping (DrinkEntry) -> Void) { completion(DrinkEntry(date: .now)) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<DrinkEntry>) -> Void) {
        completion(Timeline(entries: [DrinkEntry(date: .now)], policy: .never))
    }
}

struct DrinkComplicationView: View {
    let icon: String
    let color: Color
    @Environment(\.widgetFamily) private var family
    var body: some View {
        if family == .accessoryCorner {
            MetricIcon(name: icon, color: color, size: 20)
        } else {
            ZStack {
                AccessoryWidgetBackground()
                MetricIcon(name: icon, color: color, size: 22)
            }
        }
    }
}

struct LogWaterComplication: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MoodPalsLogWater", provider: DrinkProvider()) { _ in
            DrinkComplicationView(icon: "drop.fill", color: Color(red: 0.29, green: 0.61, blue: 0.92))
                .containerBackground(.clear, for: .widget)
                .widgetURL(URL(string: "moodpals-watch://log/water"))
                .accessibilityLabel(CL("Log water"))
        }
        .configurationDisplayName("Log Water")
        .description("Tap to log water.")
        .supportedFamilies([.accessoryCircular, .accessoryCorner])
    }
}

struct LogCaffeineComplication: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MoodPalsLogCaffeine", provider: DrinkProvider()) { _ in
            DrinkComplicationView(icon: "mug", color: Color(red: 0.77, green: 0.50, blue: 0.31))
                .containerBackground(.clear, for: .widget)
                .widgetURL(URL(string: "moodpals-watch://log/caffeine"))
                .accessibilityLabel(CL("Log caffeine"))
        }
        .configurationDisplayName("Log Caffeine")
        .description("Tap to log caffeine.")
        .supportedFamilies([.accessoryCircular, .accessoryCorner])
    }
}
