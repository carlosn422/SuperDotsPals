import SwiftUI
import WidgetKit

/// Latest health numbers and today's drinks, saved to the App Group by the watch app
/// (WatchThemeSync.refresh and WatchDrinks) so these widgets can show them without opening the app.
struct HealthSnapshot {
    var hrv: Double?, restingHeart: Double?, steps: Double?, sleepMinutes: Double?
    var water: Double?, caffeine: Double?
    static func load(at date: Date = .now) -> HealthSnapshot {
        let d = UserDefaults(suiteName: "group.com.superdotspals.wellnest.watch")
        func num(_ key: String) -> Double? { d?.object(forKey: key) as? Double }
        let today = (d?.double(forKey: "widget.drinksDay") ?? 0) == Calendar.current.startOfDay(for: date).timeIntervalSince1970
        // Steps count only for today; sleep only for the most recent night.
        let stepsToday = num("widget.stepsAt").map { Calendar.current.isDate(Date(timeIntervalSince1970: $0), inSameDayAs: date) } ?? false
        let sleepRecent = num("widget.sleepAt").map { date.timeIntervalSince1970 - $0 < 36 * 3600 } ?? false
        return HealthSnapshot(hrv: num("widget.hrv"), restingHeart: num("widget.rhr"), steps: stepsToday ? num("widget.steps") : nil,
                              sleepMinutes: sleepRecent ? num("widget.sleepMin") : nil,
                              water: today ? num("widget.water") ?? 0 : 0, caffeine: today ? num("widget.caffeine") ?? 0 : 0)
    }
}

struct HealthEntry: TimelineEntry { let date: Date; let health: HealthSnapshot; let stress: WatchStressSnapshot }

struct HealthProvider: TimelineProvider {
    func placeholder(in context: Context) -> HealthEntry {
        HealthEntry(date: .now, health: HealthSnapshot(hrv: 52, restingHeart: 61, steps: 6800, sleepMinutes: 450, water: 32, caffeine: 95),
                    stress: WatchStressSnapshot(score: 28, label: CL("Great")))
    }
    func getSnapshot(in context: Context, completion: @escaping (HealthEntry) -> Void) {
        completion(context.isPreview ? placeholder(in: context) : HealthEntry(date: .now, health: .load(), stress: .load()))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<HealthEntry>) -> Void) {
        let now = Date.now
        var entries = [HealthEntry(date: now, health: .load(at: now), stress: .load(at: now))]
        // Water and caffeine start again from zero at midnight.
        if let midnight = Calendar.current.date(byAdding: .day, value: 1, to: Calendar.current.startOfDay(for: now)) {
            entries.append(HealthEntry(date: midnight, health: .load(at: midnight), stress: .load(at: midnight)))
        }
        completion(Timeline(entries: entries, policy: .after(now.addingTimeInterval(1800))))
    }
}

/// One number with an icon: a ring toward the goal (round), icon + label (corner), or icon, title, number and bar (wide).
struct MetricComplicationView: View {
    @Environment(\.widgetFamily) private var family
    let title: String, icon: String, color: Color
    let value: Double?, goal: Double?
    let text: String, unit: String
    var face: String? = nil
    var detail: String? = nil

    private var progress: Double { guard let v = value, let g = goal, g > 0 else { return 0 } ; return min(max(v / g, 0), 1) }
    var body: some View {
        let shown = value == nil ? "–" : text
        switch family {
        case .accessoryInline:
            if icon == "mug" { Text("\(title) \(shown) \(unit)") } else { Label("\(title) \(shown) \(unit)", systemImage: icon) }
        case .accessoryCorner:
            MetricIcon(name: icon, color: color, size: 20)
                .widgetLabel {
                    if goal != nil { Gauge(value: progress) { Text(title) } currentValueLabel: { Text(shown) }.tint(color) }
                    else { Text("\(shown) \(unit)") }
                }
        case .accessoryRectangular:
            HStack(spacing: 6) {
                if let face { Image(face).resizable().scaledToFit().frame(width: 38, height: 38) }
                VStack(alignment: .leading, spacing: 1) {
                    Label { Text(title) } icon: { MetricIcon(name: icon, color: color, size: 11) }.font(.caption2.weight(.semibold)).foregroundStyle(color).widgetAccentable()
                    HStack(alignment: .firstTextBaseline, spacing: 3) {
                        Text(shown).font(.title3.bold()).monospacedDigit()
                        Text(unit).font(.caption2).foregroundStyle(.secondary)
                    }
                    if goal != nil { Gauge(value: progress) { EmptyView() }.gaugeStyle(.accessoryLinear).tint(color) }
                    else if let detail { Text(detail).font(.caption2).foregroundStyle(.secondary).lineLimit(1) }
                }
                Spacer(minLength: 0)
            }
        default:
            if goal != nil {
                Gauge(value: progress) { MetricIcon(name: icon, color: color, size: 12) } currentValueLabel: { Text(shown).monospacedDigit() }
                    .gaugeStyle(.accessoryCircular).tint(color).widgetAccentable()
            } else {
                ZStack {
                    AccessoryWidgetBackground()
                    VStack(spacing: 0) {
                        MetricIcon(name: icon, color: color, size: 11)
                        Text(shown).font(.system(size: 17, weight: .bold)).monospacedDigit().minimumScaleFactor(0.6)
                        Text(unit).font(.system(size: 9, weight: .semibold)).foregroundStyle(.secondary)
                    }
                }
            }
        }
    }
}

/// An SF Symbol, or the MoodPals mug for "mug" (full colour where the watch face allows it).
struct MetricIcon: View {
    @Environment(\.widgetRenderingMode) private var renderingMode
    let name: String, color: Color, size: CGFloat
    var body: some View {
        if name == "mug" {
            MugGlyph(tint: renderingMode == .fullColor ? nil : .white).frame(width: size * 1.3, height: size * 1.3).widgetAccentable()
        } else {
            Image(systemName: name).font(.system(size: size, weight: .semibold)).foregroundStyle(color).widgetAccentable()
        }
    }
}

private let healthFamilies: [WidgetFamily] = [.accessoryCircular, .accessoryCorner, .accessoryRectangular, .accessoryInline]
private func whole(_ v: Double?) -> String { v.map { Int($0.rounded()).formatted() } ?? "–" }
private func hours(_ minutes: Double?) -> String {
    guard let m = minutes.map({ Int($0.rounded()) }) else { return "–" }
    return m % 60 == 0 ? "\(m / 60)h" : "\(m / 60)h\(m % 60)"
}

struct HRVComplication: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MoodPalsHRV", provider: HealthProvider()) { e in
            MetricComplicationView(title: CL("HRV"), icon: "waveform.path.ecg", color: ComplicationTheme.load().accent,
                                   value: e.health.hrv, goal: nil, text: whole(e.health.hrv), unit: CL("ms"),
                                   face: ComplicationTheme.load().face(e.stress.score), detail: e.stress.score == nil ? nil : CL("Stress %@", e.stress.label))
                .containerBackground(.clear, for: .widget)
        }
        .configurationDisplayName("HRV")
        .description("Your latest heart rate variability, with your MoodPal.")
        .supportedFamilies(healthFamilies)
    }
}

struct SleepComplication: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MoodPalsSleep", provider: HealthProvider()) { e in
            MetricComplicationView(title: CL("Sleep"), icon: "bed.double.fill", color: Color(red: 0.42, green: 0.36, blue: 0.85),
                                   value: e.health.sleepMinutes, goal: 480, text: hours(e.health.sleepMinutes), unit: CL("of 8h"))
                .containerBackground(.clear, for: .widget)
        }
        .configurationDisplayName("Sleep")
        .description("Last night's sleep.")
        .supportedFamilies(healthFamilies)
    }
}

struct RestingHeartComplication: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MoodPalsRestingHeart", provider: HealthProvider()) { e in
            MetricComplicationView(title: CL("Resting heart"), icon: "heart.fill", color: Color(red: 0.88, green: 0.31, blue: 0.37),
                                   value: e.health.restingHeart, goal: nil, text: whole(e.health.restingHeart), unit: CL("bpm"))
                .containerBackground(.clear, for: .widget)
        }
        .configurationDisplayName("Resting heart")
        .description("Your latest resting heart rate.")
        .supportedFamilies(healthFamilies)
    }
}

struct StepsComplication: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MoodPalsSteps", provider: HealthProvider()) { e in
            MetricComplicationView(title: CL("Steps"), icon: "figure.walk", color: Color(red: 0.23, green: 0.66, blue: 0.52),
                                   value: e.health.steps, goal: 10000, text: whole(e.health.steps), unit: CL("steps"))
                .containerBackground(.clear, for: .widget)
        }
        .configurationDisplayName("Steps")
        .description("Steps from your last Apple Health sync.")
        .supportedFamilies(healthFamilies)
    }
}

// Same daily goals the watch app's drink cups use (DrinksView).
struct WaterTodayComplication: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MoodPalsWaterToday", provider: HealthProvider()) { e in
            MetricComplicationView(title: CL("Water"), icon: "drop.fill", color: Color(red: 0.29, green: 0.61, blue: 0.92),
                                   value: e.health.water, goal: 64, text: whole(e.health.water), unit: CL("of 64 oz"))
                .containerBackground(.clear, for: .widget)
        }
        .configurationDisplayName("Water today")
        .description("Water you've logged today.")
        .supportedFamilies(healthFamilies)
    }
}

struct CaffeineTodayComplication: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MoodPalsCaffeineToday", provider: HealthProvider()) { e in
            MetricComplicationView(title: CL("Caffeine"), icon: "mug", color: Color(red: 0.77, green: 0.50, blue: 0.31),
                                   value: e.health.caffeine, goal: 400, text: whole(e.health.caffeine), unit: CL("of 400 mg"))
                .containerBackground(.clear, for: .widget)
        }
        .configurationDisplayName("Caffeine today")
        .description("Caffeine you've logged today.")
        .supportedFamilies(healthFamilies)
    }
}
