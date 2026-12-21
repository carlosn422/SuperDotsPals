import SwiftUI
import WidgetKit

// Written by the watch app (WatchThemeSync.refresh) whenever it syncs.
struct WatchStressSnapshot {
    var score: Int?
    var label: String
    static func load(at date: Date = .now) -> WatchStressSnapshot {
        let d = UserDefaults(suiteName: "group.com.superdotspals.wellnest.watch")
        let updated = d?.double(forKey: "stressUpdated") ?? 0
        let fresh = updated > 0 && date.timeIntervalSince1970 - updated < 24 * 3600
        let score = d?.object(forKey: "stressScore") as? Int
        guard fresh, let score else { return WatchStressSnapshot(score: nil, label: "") }
        return WatchStressSnapshot(score: score, label: stressLabel(score))
    }
}

// Same bands as StressEngine.ts / the watch app.
private func stressLabel(_ score: Int) -> String {
    CL(score < 35 ? "Great" : score < 60 ? "Normal" : score < 80 ? "Elevated" : "Overload")
}

private func color(_ score: Int?) -> Color {
    guard let s = score else { return .gray }
    return s < 35 ? .green : s < 60 ? .blue : s < 80 ? .orange : .pink
}

// Theme picked on the iPhone or watch (WatchTheme.swift), shared through the App Group.
struct ComplicationTheme {
    var id: String
    var accent: Color
    static func load() -> ComplicationTheme {
        let id = UserDefaults(suiteName: "group.com.superdotspals.wellnest.watch")?.string(forKey: "watchTheme") ?? "purple"
        let legacy = ["bloop": "purple", "poppy": "pink", "mochi": "blue", "zuzu": "gold", "nori": "green"]
        let key = legacy[id] ?? id
        let accents: [String: Color] = ["purple": Color(red: 0.44, green: 0.22, blue: 0.91), "pink": Color(red: 0.91, green: 0.42, blue: 0.54),
                                        "blue": Color(red: 0.28, green: 0.55, blue: 0.85), "gold": Color(red: 0.89, green: 0.64, blue: 0.15),
                                        "green": Color(red: 0.23, green: 0.66, blue: 0.52), "teal": Color(red: 0.17, green: 0.70, blue: 0.69),
                                        "orange": Color(red: 0.94, green: 0.48, blue: 0.25), "red": Color(red: 0.88, green: 0.31, blue: 0.37)]
        return ComplicationTheme(id: key, accent: accents[key] ?? accents["purple"]!)
    }
    /// A theme's own face image ("<theme>_face_<level>") if bundled, otherwise the shared MoodPal face for that level.
    func face(_ score: Int?) -> String {
        let level = score.map { $0 < 35 ? "great" : $0 < 60 ? "normal" : $0 < 80 ? "elevated" : "overload" } ?? "great"
        let custom = "\(id)_face_\(level)"
        return UIImage(named: custom) != nil ? custom : "face_\(level)"
    }
}

/// Latest confirmed mood cached by the watch app (SharedMoodState.swift). A picked mood holds for an hour;
/// after that the MoodPal follows the latest stress score (same rule as the watch and iPhone apps).
/// Without a cached mood (before the first sync) it shows Calm; a cached mood is never replaced while data is unavailable.
struct ComplicationMood {
    var name: String
    var image: String
    static var manualSetAt: Date { SharedMoodStore.load()?.updatedAt ?? Date(timeIntervalSince1970: 0) }
    static func load(at date: Date = .now) -> ComplicationMood {
        let state = SharedMoodStore.load()
        let stress = WatchStressSnapshot.load(at: date)
        let d = UserDefaults(suiteName: SharedMoodStore.appGroup)
        let stressAt = d.map { Date(timeIntervalSince1970: $0.double(forKey: "stressUpdated")) }
        let mood = SharedMoodStore.display(manual: state?.mood ?? "Calm", setAt: state?.updatedAt ?? Date(timeIntervalSince1970: 0),
                                           stressScore: stress.score, stressAt: stressAt, now: date)
        let emotion = MoodArt.emotion(mood)
        let image = emotion == "fear" ? "mood_fear_v2" : "mood_\(emotion)"
        return ComplicationMood(name: CL(MoodLabel.display(mood.capitalized)), image: image)
    }
}

/// Colour MoodPal on full-colour faces; a template silhouette (face details cut out)
/// where watchOS tints or desaturates complications, which would otherwise blank the artwork.
struct MoodPalImage: View {
    @Environment(\.widgetRenderingMode) private var renderingMode
    let mood: ComplicationMood

    var body: some View {
        if renderingMode == .fullColor {
            Image(mood.image).resizable().scaledToFit()
        } else if #available(watchOS 11.0, *), renderingMode == .accented {
            Image(mood.image).resizable().widgetAccentedRenderingMode(.fullColor).scaledToFit()
        } else {
            Image(mood.image + "_mask").resizable().renderingMode(.template).scaledToFit().widgetAccentable()
        }
    }
}

struct ComplicationEntry: TimelineEntry {
    let date: Date
    let snapshot: WatchStressSnapshot
    let mood: ComplicationMood
    static func at(_ date: Date) -> ComplicationEntry {
        ComplicationEntry(date: date, snapshot: .load(at: date), mood: .load(at: date))
    }
}

struct ComplicationProvider: TimelineProvider {
    func placeholder(in context: Context) -> ComplicationEntry {
        ComplicationEntry(date: .now, snapshot: WatchStressSnapshot(score: 28, label: CL("Great")), mood: ComplicationMood(name: CL("Calm"), image: "mood_disgust"))
    }
    func getSnapshot(in context: Context, completion: @escaping (ComplicationEntry) -> Void) {
        completion(context.isPreview ? placeholder(in: context) : .at(.now))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<ComplicationEntry>) -> Void) {
        var entries = [ComplicationEntry.at(.now)]
        // Switch from the picked mood to the stress-based mood when the one-hour hold ends.
        let holdEnds = ComplicationMood.manualSetAt.addingTimeInterval(SharedMoodStore.manualHold)
        if holdEnds > .now { entries.append(.at(holdEnds.addingTimeInterval(1))) }
        completion(Timeline(entries: entries, policy: .after(.now.addingTimeInterval(1800))))
    }
}

/// "Mood": your current MoodPal.
struct MoodComplicationView: View {
    @Environment(\.widgetFamily) private var family
    let entry: ComplicationEntry
    var body: some View {
        let theme = ComplicationTheme.load()
        let mood = entry.mood
        switch family {
        case .accessoryInline:
            Text(CL("Feeling %@", mood.name))
        case .accessoryCorner:
            MoodPalImage(mood: mood).padding(2)
                .widgetLabel { Text(mood.name).foregroundStyle(theme.accent) }
        default:
            ZStack {
                AccessoryWidgetBackground()
                MoodPalImage(mood: mood).padding(4)
            }
        }
    }
}

/// "Mood & Stress": MoodPal, mood name and stress bar.
struct MoodStressComplicationView: View {
    @Environment(\.widgetFamily) private var family
    let entry: ComplicationEntry
    var body: some View {
        let s = entry.snapshot
        let theme = ComplicationTheme.load()
        let mood = entry.mood
        switch family {
        case .accessoryInline:
            Text(s.score == nil ? CL("Feeling %@", mood.name) : CL("%@ · Stress %@", mood.name, s.label))
        case .accessoryRectangular:
            HStack(spacing: 6) {
                MoodPalImage(mood: mood).frame(width: 40, height: 40)
                VStack(alignment: .leading) {
                    Text(mood.name).font(.headline).foregroundStyle(theme.accent)
                    Text(s.score == nil ? CL("Stress –") : "\(s.label) · \(s.score!)").font(.caption2).foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.8)
                    Gauge(value: Double(s.score ?? 0), in: 0...100) { EmptyView() }.gaugeStyle(.accessoryLinear).tint(theme.accent)
                }
            }
        default:
            ZStack {
                Gauge(value: Double(s.score ?? 0), in: 0...100) { EmptyView() }.gaugeStyle(.accessoryCircularCapacity).tint(theme.accent)
                MoodPalImage(mood: mood).padding(6)
            }
        }
    }
}

/// "Stress score": the number with a ring.
struct StressScoreComplicationView: View {
    @Environment(\.widgetFamily) private var family
    let entry: ComplicationEntry
    var body: some View {
        let s = entry.snapshot
        let theme = ComplicationTheme.load()
        switch family {
        case .accessoryInline:
            Text(s.score == nil ? CL("Stress –") : CL("Stress %ld %@", s.score!, s.label))
        case .accessoryCorner:
            Text(s.score.map(String.init) ?? "–").font(.title3.bold()).foregroundStyle(theme.accent)
                .widgetLabel { Text(s.score == nil ? CL("Stress") : s.label).foregroundStyle(theme.accent) }
        default:
            // Number and label sit inside the ring so the text never covers it.
            ZStack {
                Gauge(value: Double(s.score ?? 0), in: 0...100) { EmptyView() }.gaugeStyle(.accessoryCircularCapacity).tint(theme.accent)
                VStack(spacing: 0) {
                    Text(s.score.map(String.init) ?? "–").font(.system(size: 17, weight: .bold, design: .rounded)).monospacedDigit()
                    Text(CL("Stress")).font(.system(size: 8, weight: .semibold)).foregroundStyle(.secondary)
                }
                .lineLimit(1).minimumScaleFactor(0.6).padding(.horizontal, 9)
            }
        }
    }
}

struct MoodComplication: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MoodPalsMoodComplication", provider: ComplicationProvider()) { entry in
            MoodComplicationView(entry: entry).containerBackground(.clear, for: .widget)
        }
        .configurationDisplayName("Mood")
        .description("Your current MoodPal.")
        .supportedFamilies([.accessoryCircular, .accessoryCorner, .accessoryInline])
    }
}

struct StressComplication: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MoodPalsStressComplication", provider: ComplicationProvider()) { entry in
            MoodStressComplicationView(entry: entry).containerBackground(.clear, for: .widget)
        }
        .configurationDisplayName("Mood & Stress")
        .description("Your MoodPal, mood and stress level.")
        .supportedFamilies([.accessoryRectangular, .accessoryCircular, .accessoryInline])
    }
}

struct StressScoreComplication: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MoodPalsStressScore", provider: ComplicationProvider()) { entry in
            StressScoreComplicationView(entry: entry).containerBackground(.clear, for: .widget)
        }
        .configurationDisplayName("Stress score")
        .description("Your latest stress score.")
        .supportedFamilies([.accessoryCircular, .accessoryCorner, .accessoryInline])
    }
}

/// Unread Circle reactions and Little Signals, saved by the watch app (CircleWatch.swift) whenever the count changes.
struct CircleEntry: TimelineEntry { let date: Date; let unread: Int }
struct CircleProvider: TimelineProvider {
    private func load() -> Int { UserDefaults(suiteName: "group.com.superdotspals.wellnest.watch")?.integer(forKey: "circleUnread") ?? 0 }
    func placeholder(in context: Context) -> CircleEntry { CircleEntry(date: .now, unread: 0) }
    func getSnapshot(in context: Context, completion: @escaping (CircleEntry) -> Void) { completion(CircleEntry(date: .now, unread: context.isPreview ? 2 : load())) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<CircleEntry>) -> Void) {
        completion(Timeline(entries: [CircleEntry(date: .now, unread: load())], policy: .never))
    }
}

struct CircleComplicationView: View {
    @Environment(\.widgetFamily) private var family
    let entry: CircleEntry
    private let pink = Color(red: 0.91, green: 0.42, blue: 0.54)
    var body: some View {
        let n = entry.unread
        let text = n == 0 ? CL("Circle: all caught up") : n == 1 ? CL("1 new in Circle") : CL("%ld new in Circle", n)
        switch family {
        case .accessoryInline:
            Label(text, systemImage: "person.2.fill")
        case .accessoryCorner:
            Image(systemName: "person.2.fill").font(.title3.bold()).foregroundStyle(pink)
                .widgetLabel { Text(n == 0 ? CL("Circle") : CL("%ld new", n)) }
        default:
            ZStack {
                AccessoryWidgetBackground()
                Image(systemName: "person.2.fill").font(.system(size: 18, weight: .bold)).foregroundStyle(pink)
            }
            .overlay(alignment: .topTrailing) {
                if n > 0 {
                    Text(n > 9 ? "9+" : "\(n)").font(.system(size: 11, weight: .bold)).foregroundStyle(.white)
                        .padding(.horizontal, 4).frame(minWidth: 18, minHeight: 18).background(Capsule().fill(.red))
                }
            }
            .widgetAccentable()
        }
    }
}

struct CircleComplication: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MoodPalsCircle", provider: CircleProvider()) { entry in
            CircleComplicationView(entry: entry).containerBackground(.clear, for: .widget)
                .accessibilityLabel(entry.unread == 0 ? CL("Circle, all caught up") : CL("Circle, %ld new", entry.unread))
        }
        .configurationDisplayName("Circle")
        .description("New reactions and Little Signals from your Circle.")
        .supportedFamilies([.accessoryCircular, .accessoryCorner, .accessoryInline])
    }
}

/// Running Screen Break timer, saved by the watch app (ScreenBreakWatch.swift). The countdown and ring are drawn by the system, so no extra refreshes are needed.
struct TimerEntry: TimelineEntry { let date: Date; let child: String?; let start: Date; let end: Date }
struct TimerProvider: TimelineProvider {
    private func load(_ now: Date) -> TimerEntry {
        let d = UserDefaults(suiteName: "group.com.superdotspals.wellnest.watch")
        let end = Date(timeIntervalSince1970: d?.double(forKey: "breakDeadline") ?? 0)
        let start = Date(timeIntervalSince1970: d?.double(forKey: "breakStart") ?? 0)
        guard end > now, let child = d?.string(forKey: "breakChild") else { return TimerEntry(date: now, child: nil, start: now, end: now) }
        return TimerEntry(date: now, child: child, start: min(start, now), end: end)
    }
    func placeholder(in context: Context) -> TimerEntry { TimerEntry(date: .now, child: "Mia", start: .now, end: .now.addingTimeInterval(1500)) }
    func getSnapshot(in context: Context, completion: @escaping (TimerEntry) -> Void) { completion(context.isPreview ? placeholder(in: context) : load(.now)) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<TimerEntry>) -> Void) {
        let e = load(.now)
        var entries = [e]
        if e.child != nil { entries.append(TimerEntry(date: e.end, child: nil, start: e.end, end: e.end)) }
        completion(Timeline(entries: entries, policy: .never))
    }
}

struct TimerComplicationView: View {
    @Environment(\.widgetFamily) private var family
    let entry: TimerEntry
    private let green = Color(red: 0.35, green: 0.80, blue: 0.01)
    var body: some View {
        if let child = entry.child {
            switch family {
            case .accessoryInline:
                Text("\(child) · \(Text(timerInterval: entry.start...entry.end, countsDown: true))")
            case .accessoryRectangular:
                VStack(alignment: .leading, spacing: 2) {
                    Label(child, systemImage: "timer").font(.headline).foregroundStyle(green).widgetAccentable()
                    Text(timerInterval: entry.start...entry.end, countsDown: true).font(.title3.bold()).monospacedDigit()
                    ProgressView(timerInterval: entry.start...entry.end, countsDown: true) { EmptyView() } currentValueLabel: { EmptyView() }
                        .tint(green)
                }
            default:
                ProgressView(timerInterval: entry.start...entry.end, countsDown: true) { Text(child.prefix(1)) } currentValueLabel: {
                    Text(child.prefix(1)).font(.headline.bold())
                }
                .progressViewStyle(.circular).tint(green).widgetAccentable()
            }
        } else {
            switch family {
            case .accessoryInline: Label(CL("No timer running"), systemImage: "timer")
            case .accessoryRectangular:
                Label(CL("No timer running"), systemImage: "timer").font(.headline)
            default:
                ZStack { AccessoryWidgetBackground(); Image(systemName: "timer").font(.system(size: 18, weight: .bold)) }
            }
        }
    }
}

struct TimerComplication: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MoodPalsScreenTime", provider: TimerProvider()) { entry in
            TimerComplicationView(entry: entry).containerBackground(.clear, for: .widget)
                .accessibilityLabel(entry.child.map { CL("%@'s screen time is running", $0) } ?? CL("No screen-time timer running"))
        }
        .configurationDisplayName("Screen time")
        .description("Time left on a running Screen Break timer.")
        .supportedFamilies([.accessoryCircular, .accessoryRectangular, .accessoryInline])
    }
}

@main
struct MoodPalsComplications: WidgetBundle {
    var body: some Widget {
        MoodComplication()
        StressComplication()
        StressScoreComplication()
        CircleComplication()
        TimerComplication()
        LogWaterComplication()
        LogCaffeineComplication()
        HRVComplication()
        SleepComplication()
        RestingHeartComplication()
        StepsComplication()
        WaterTodayComplication()
        CaffeineTodayComplication()
    }
}
