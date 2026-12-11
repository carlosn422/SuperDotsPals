import SwiftUI
import WidgetKit

private let todayGroup = "group.com.superdotspals.wellnest"

/// Widget text in the MoodPals language picked on the iPhone (App.tsx saves it to the App Group). Spanish is in es.lproj.
func WL(_ key: String) -> String {
    let code = UserDefaults(suiteName: todayGroup)?.string(forKey: "lang") ?? Bundle.main.preferredLocalizations.first ?? "en"
    guard code != "en", let path = Bundle.main.path(forResource: code, ofType: "lproj"), let bundle = Bundle(path: path) else { return key }
    return bundle.localizedString(forKey: key, value: key, table: nil)
}
func WL(_ key: String, _ args: CVarArg...) -> String { String(format: WL(key), arguments: args) }

func widgetDayKey(_ d: Date) -> String {
    let c = Calendar.current.dateComponents([.year, .month, .day], from: d)
    return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
}

private func groupDict(_ key: String) -> [String: Any] {
    let d = UserDefaults(suiteName: todayGroup)
    return (d?.data(forKey: key)).flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] } ?? d?.dictionary(forKey: key) ?? [:]
}
private func groupInt(_ v: [String: Any], _ key: String) -> Int? {
    let n = (v[key] as? NSNumber)?.intValue ?? Int(v[key] as? String ?? "")
    return (n ?? -1) >= 0 ? n : nil
}

let sleepGoalMinutes = 480, stepGoal = 10_000, daylightGoalMinutes = 20

/// Written by the iPhone app (WidgetBridge.ts): Health numbers after each sync, drinks after each log, and whether Plus is active.
struct TodayData {
    var sleep: Int?, steps: Int?, daylight: Int?
    var water = 0, caffeine = 0, waterGoal = 64, caffeineLimit = 400
    var plus = false

    static let sample = TodayData(sleep: 440, steps: 6240, daylight: 14, water: 40, caffeine: 160, plus: true)

    static func load() -> TodayData {
        let today = widgetDayKey(Date())
        let health = groupDict("stressSnapshot"), drinks = groupDict("drinksToday")
        let healthToday = health["day"] as? String == today, drinksToday = drinks["day"] as? String == today
        let plusValue = UserDefaults(suiteName: todayGroup)?.object(forKey: "plusActive")
        let plus = (plusValue as? NSNumber)?.intValue == 1 || (plusValue as? String) == "1"
        return TodayData(sleep: groupInt(health, "sleep"),
                         steps: healthToday ? groupInt(health, "steps") : nil,
                         daylight: healthToday ? groupInt(health, "daylight") : nil,
                         water: drinksToday ? groupInt(drinks, "water") ?? 0 : 0,
                         caffeine: drinksToday ? groupInt(drinks, "caffeine") ?? 0 : 0,
                         waterGoal: groupInt(drinks, "waterGoal") ?? 64,
                         caffeineLimit: groupInt(drinks, "caffeineLimit") ?? 400,
                         plus: plus)
    }
}

struct TodayEntry: TimelineEntry {
    let date: Date
    let data: TodayData
    let stress: StressSnapshot
}

struct TodayProvider: TimelineProvider {
    func placeholder(in context: Context) -> TodayEntry {
        TodayEntry(date: .now, data: .sample, stress: StressSnapshot(score: 28, level: "Great", updated: .now, energy: 74, hrv: 52))
    }
    func getSnapshot(in context: Context, completion: @escaping (TodayEntry) -> Void) {
        completion(context.isPreview ? placeholder(in: context) : TodayEntry(date: .now, data: .load(), stress: .load()))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<TodayEntry>) -> Void) {
        // Refresh every 30 minutes, and right at midnight so today's numbers start over.
        let midnight = Calendar.current.startOfDay(for: .now.addingTimeInterval(86_400))
        let next = min(Date.now.addingTimeInterval(1800), midnight)
        completion(Timeline(entries: [TodayEntry(date: .now, data: .load(), stress: .load())], policy: .after(next)))
    }
}

// MARK: Shared pieces

let widgetInk = Color(red: 0.15, green: 0.13, blue: 0.20)
let widgetGray = Color(red: 0.70, green: 0.69, blue: 0.75)
let sleepColor = Color(red: 0.42, green: 0.36, blue: 0.85)
let stepsColor = Color(red: 0.23, green: 0.66, blue: 0.53)
let daylightColor = Color(red: 0.95, green: 0.62, blue: 0.16)
let waterColor = Color(red: 0.29, green: 0.61, blue: 0.92)
let caffeineColor = Color(red: 0.66, green: 0.44, blue: 0.36)
let plusColor = Color(red: 0.48, green: 0.36, blue: 0.90)
let palPurple = Color(red: 0.44, green: 0.22, blue: 0.91)

/// "7h 20m": big digits with small grey units.
func valueText(_ parts: [(String, Bool)]) -> Text {
    parts.reduce(Text("")) { t, p in
        t + (p.1 ? Text(p.0).font(.system(size: 15, weight: .bold, design: .rounded)).foregroundColor(widgetGray)
                 : Text(p.0).font(.system(size: 25, weight: .heavy, design: .rounded)).foregroundColor(widgetInk))
    }
}

struct PlusTag: View {
    var body: some View {
        Text("PLUS").font(.system(size: 10, weight: .black)).kerning(0.5).foregroundStyle(.white)
            .padding(.horizontal, 6).padding(.vertical, 2).background(RoundedRectangle(cornerRadius: 6).fill(plusColor))
    }
}

/// Numbers sit above the ring, never on it.
struct RingCard: View {
    let value: Text, sub: String, progress: Double, color: Color, symbol: String
    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            value.lineLimit(1).minimumScaleFactor(0.6)
            Text(sub).font(.system(size: 13, weight: .bold)).foregroundStyle(widgetGray).lineLimit(1).minimumScaleFactor(0.7)
            Spacer(minLength: 6)
            ZStack {
                Circle().stroke(color.opacity(0.18), lineWidth: 10)
                Circle().trim(from: 0, to: min(max(progress, 0), 1)).stroke(color, style: StrokeStyle(lineWidth: 10, lineCap: .round)).rotationEffect(.degrees(-90))
                Circle().fill(color.opacity(0.12)).scaleEffect(0.56)
                Image(systemName: symbol).font(.system(size: 20, weight: .bold)).foregroundStyle(color)
            }
            .aspectRatio(1, contentMode: .fit).frame(maxWidth: 86, maxHeight: 86).frame(maxWidth: .infinity)
        }
    }
}

struct RingAccessory: View {
    let progress: Double, symbol: String, label: String
    var body: some View {
        Gauge(value: min(max(progress, 0), 1)) { Image(systemName: symbol) } currentValueLabel: {
            VStack(spacing: 0) { Image(systemName: symbol).font(.system(size: 10, weight: .bold)); Text(label).font(.system(size: 12, weight: .bold, design: .rounded)) }
        }
        .gaugeStyle(.accessoryCircularCapacity)
    }
}

// MARK: Sleep, Steps, Daylight

struct MetricWidgetView: View {
    enum Kind { case sleep, steps, daylight }
    @Environment(\.widgetFamily) private var family
    let kind: Kind
    let entry: TodayEntry

    var body: some View {
        let d = entry.data
        switch kind {
        case .sleep:
            let m = d.sleep
            body(value: m.map { valueText([("\($0 / 60)", false), ("h ", true), ("\($0 % 60)", false), ("m", true)]) } ?? valueText([("–", false)]),
                 short: m.map { "\($0 / 60)h" } ?? "–", sub: WL("of %ldh", sleepGoalMinutes / 60),
                 progress: Double(m ?? 0) / Double(sleepGoalMinutes), color: sleepColor, symbol: "moon.zzz.fill",
                 a11y: m.map { WL("Sleep, %ld hours %ld minutes", $0 / 60, $0 % 60) } ?? WL("No sleep recorded"))
        case .steps:
            let s = d.steps
            body(value: valueText([(s.map { $0.formatted() } ?? "–", false)]),
                 short: s.map { $0 >= 1000 ? "\($0 / 1000)k" : "\($0)" } ?? "–", sub: WL("of %@ steps", stepGoal.formatted()),
                 progress: Double(s ?? 0) / Double(stepGoal), color: stepsColor, symbol: "figure.walk",
                 a11y: s.map { WL("%@ steps today", $0.formatted()) } ?? WL("No steps yet today"))
        case .daylight:
            let m = d.daylight
            body(value: valueText([(m.map(String.init) ?? "–", false), (" min", true)]),
                 short: m.map(String.init) ?? "–", sub: WL("of %ld min daylight", daylightGoalMinutes),
                 progress: Double(m ?? 0) / Double(daylightGoalMinutes), color: daylightColor, symbol: "sun.max.fill",
                 a11y: m.map { WL("%ld minutes of daylight today", $0) } ?? WL("No daylight yet today"))
        }
    }

    @ViewBuilder private func body(value: Text, short: String, sub: String, progress: Double, color: Color, symbol: String, a11y: String) -> some View {
        Group {
            if family == .accessoryCircular { RingAccessory(progress: progress, symbol: symbol, label: short) }
            else { RingCard(value: value, sub: sub, progress: progress, color: color, symbol: symbol) }
        }
        .accessibilityElement(children: .ignore).accessibilityLabel(a11y)
        .widgetURL(URL(string: "wellnest://health"))
    }
}

// MARK: Water and Caffeine (Plus)

struct GlassShape: Shape {
    func path(in r: CGRect) -> Path {
        let inset = r.width * 0.12, rad = r.width * 0.16
        var p = Path()
        p.move(to: CGPoint(x: r.minX, y: r.minY))
        p.addLine(to: CGPoint(x: r.maxX, y: r.minY))
        p.addLine(to: CGPoint(x: r.maxX - inset, y: r.maxY - rad))
        p.addQuadCurve(to: CGPoint(x: r.maxX - inset - rad, y: r.maxY), control: CGPoint(x: r.maxX - inset, y: r.maxY))
        p.addLine(to: CGPoint(x: r.minX + inset + rad, y: r.maxY))
        p.addQuadCurve(to: CGPoint(x: r.minX + inset, y: r.maxY - rad), control: CGPoint(x: r.minX + inset, y: r.maxY))
        p.closeSubpath()
        return p
    }
}

struct GlassWave: Shape {
    var level: Double
    func path(in r: CGRect) -> Path {
        let l = min(max(level, 0), 1)
        guard l > 0 else { return Path() }
        let top = r.maxY - r.height * l, amp = l >= 1 ? 0 : r.height * 0.03
        var p = Path()
        p.move(to: CGPoint(x: r.minX, y: r.maxY))
        p.addLine(to: CGPoint(x: r.minX, y: top))
        for x in stride(from: 0, through: r.width, by: 2) {
            p.addLine(to: CGPoint(x: r.minX + x, y: top + amp * sin(x / r.width * 2 * .pi + l * 10)))
        }
        p.addLine(to: CGPoint(x: r.maxX, y: r.maxY))
        p.closeSubpath()
        return p
    }
}

struct WaterGlass: View {
    var level: Double
    var body: some View {
        ZStack {
            GlassShape().fill(waterColor.opacity(0.08))
            GlassWave(level: level).fill(LinearGradient(colors: [waterColor.opacity(0.7), waterColor], startPoint: .top, endPoint: .bottom)).clipShape(GlassShape())
            GlassShape().stroke(waterColor.opacity(0.55), lineWidth: 2.5)
        }
        .aspectRatio(160 / 200, contentMode: .fit)
        .accessibilityHidden(true)
    }
}

struct DrinkWidgetView: View {
    @Environment(\.widgetFamily) private var family
    @Environment(\.widgetRenderingMode) private var renderingMode
    let water: Bool
    let entry: TodayEntry

    var body: some View {
        let d = entry.data
        let amount = water ? d.water : d.caffeine, goal = water ? d.waterGoal : d.caffeineLimit
        let level = d.plus ? Double(amount) / Double(max(goal, 1)) : 0
        let name = WL(water ? "Water" : "Caffeine")
        Group {
            if family == .accessoryCircular {
                Gauge(value: min(level, 1)) { Text(name) } currentValueLabel: {
                    VStack(spacing: 0) {
                        if water { Image(systemName: "drop.fill").font(.system(size: 10, weight: .bold)) }
                        else { MugGlyph(tint: renderingMode == .fullColor ? nil : .white).frame(width: 14, height: 14) }
                        Text(d.plus ? "\(amount)" : "PLUS").font(.system(size: d.plus ? 12 : 8, weight: .bold, design: .rounded))
                    }
                }
                .gaugeStyle(.accessoryCircularCapacity)
            } else {
                VStack(alignment: .leading, spacing: 1) {
                    HStack(alignment: .top) {
                        if d.plus { valueText([("\(amount)", false), (water ? " oz" : " mg", true)]).lineLimit(1).minimumScaleFactor(0.6) }
                        else { Text(name).font(.system(size: 22, weight: .heavy, design: .rounded)).foregroundStyle(widgetInk).lineLimit(1).minimumScaleFactor(0.6) }
                        Spacer(minLength: 4)
                        if !d.plus { PlusTag() }
                    }
                    Text(d.plus ? WL(water ? "of %ld oz" : "of %ld mg", goal) : WL("Get Plus to track"))
                        .font(.system(size: 13, weight: .bold)).foregroundStyle(widgetGray).lineLimit(1).minimumScaleFactor(0.7)
                    Spacer(minLength: 6)
                    Group { if water { WaterGlass(level: level) } else { MugGlyph(level: level) } }
                        .frame(maxWidth: 92, maxHeight: 84).frame(maxWidth: .infinity)
                }
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(d.plus ? WL(water ? "Water, %ld of %ld ounces today" : "Caffeine, %ld of %ld milligrams today", amount, goal) : WL("%@ needs MoodPals Plus", name))
        .widgetURL(URL(string: d.plus ? (water ? "wellnest://drink/water" : "wellnest://drink/caffeine") : "wellnest://plus"))
    }
}

// MARK: Today's status

func palAsset(_ level: String) -> String {
    switch level { case "Great": return "pal_calm"; case "Elevated": return "pal_anxious"; case "Overload": return "pal_angry"; default: return "pal_joy" }
}

struct TodayStatusView: View {
    let entry: TodayEntry
    var body: some View {
        let s = entry.stress
        let color = s.score == nil ? palPurple : stressColor(s.score)
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 5) {
                Image(palAsset(s.level)).resizable().scaledToFit().frame(width: 24, height: 24)
                Text(WL("Today's status")).font(.system(size: 13, weight: .bold)).foregroundStyle(Color(red: 0.43, green: 0.42, blue: 0.49)).lineLimit(1).minimumScaleFactor(0.7)
            }
            Text(s.score == nil ? WL("Open MoodPals") : WL(s.level)).font(.system(size: s.score == nil ? 20 : 28, weight: .heavy, design: .rounded))
                .foregroundStyle(color).lineLimit(1).minimumScaleFactor(0.6).padding(.top, 3)
            StressBar(score: s.score).padding(.vertical, 8)
            Spacer(minLength: 0)
            Link(destination: URL(string: "wellnest://call")!) {
                HStack(spacing: 5) { Image(systemName: "bubble.left.and.bubble.right.fill"); Text(WL("Talk to pal")).lineLimit(1).minimumScaleFactor(0.7) }
                    .font(.system(size: 14, weight: .heavy)).foregroundStyle(palPurple)
                    .frame(maxWidth: .infinity).padding(.vertical, 9)
                    .background(RoundedRectangle(cornerRadius: 15).fill(palPurple.opacity(0.1)))
            }
        }
    }
}

/// Four stress bands (Great → Overload) with a dot on the current one.
struct StressBar: View {
    let score: Int?
    private static let bands = [Color(red: 0.30, green: 0.73, blue: 0.50), Color(red: 0.54, green: 0.61, blue: 0.94), Color(red: 0.95, green: 0.65, blue: 0.44), Color(red: 0.93, green: 0.44, blue: 0.53)]
    var body: some View {
        let band = score.map { $0 < 35 ? 0 : $0 < 60 ? 1 : $0 < 80 ? 2 : 3 }
        HStack(spacing: 3) {
            ForEach(0..<4, id: \.self) { i in
                Capsule().fill(Self.bands[i].opacity(band == nil || band == i ? 1 : 0.3)).frame(height: 8)
                    .overlay { if band == i { Circle().fill(.white).frame(width: 13, height: 13).overlay(Circle().stroke(Self.bands[i], lineWidth: 3)) } }
            }
        }
        .accessibilityHidden(true)
    }
}

// MARK: Widgets

private let card = Color.white

struct SleepWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MoodPalsSleepWidget", provider: TodayProvider()) { MetricWidgetView(kind: .sleep, entry: $0).containerBackground(card, for: .widget) }
            .configurationDisplayName(WL("Sleep")).description(WL("Last night's sleep toward 8 hours."))
            .supportedFamilies([.systemSmall, .accessoryCircular])
    }
}
struct StepsWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MoodPalsStepsWidget", provider: TodayProvider()) { MetricWidgetView(kind: .steps, entry: $0).containerBackground(card, for: .widget) }
            .configurationDisplayName(WL("Steps")).description(WL("Today's steps toward 10,000."))
            .supportedFamilies([.systemSmall, .accessoryCircular])
    }
}
struct DaylightWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MoodPalsDaylightWidget", provider: TodayProvider()) { MetricWidgetView(kind: .daylight, entry: $0).containerBackground(card, for: .widget) }
            .configurationDisplayName(WL("Daylight")).description(WL("Time in daylight today, from your Apple Watch."))
            .supportedFamilies([.systemSmall, .accessoryCircular])
    }
}
struct WaterWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MoodPalsWaterWidget", provider: TodayProvider()) { DrinkWidgetView(water: true, entry: $0).containerBackground(card, for: .widget) }
            .configurationDisplayName(WL("Water")).description(WL("Water you've logged today. Needs MoodPals Plus."))
            .supportedFamilies([.systemSmall, .accessoryCircular])
    }
}
struct CaffeineWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MoodPalsCaffeineWidget", provider: TodayProvider()) { DrinkWidgetView(water: false, entry: $0).containerBackground(card, for: .widget) }
            .configurationDisplayName(WL("Caffeine")).description(WL("Caffeine you've logged today. Needs MoodPals Plus."))
            .supportedFamilies([.systemSmall, .accessoryCircular])
    }
}
struct TodayStatusWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MoodPalsTodayWidget", provider: TodayProvider()) { TodayStatusView(entry: $0).containerBackground(card, for: .widget) }
            .configurationDisplayName(WL("Today's status")).description(WL("Your stress level today, with a shortcut to talk to your pal."))
            .supportedFamilies([.systemSmall])
    }
}
