import SwiftUI
import WatchKit

struct BreathStep {
    enum Kind { case inhale, top, hold, exhale }
    let kind: Kind
    let label: String
    let word: String
    let seconds: Double
}

/// Same rhythms as the iPhone. Calm: resonance breathing, about 6 breaths a minute. Sigh: cyclic sighing,
/// two breaths in and a long breath out. Focus: box breathing.
enum BreathRhythm: String, CaseIterable, Identifiable {
    case calm, sigh, focus
    var id: String { rawValue }
    var name: String {
        switch self { case .calm: return L("Calm"); case .sigh: return L("Sigh"); case .focus: return L("Focus") }
    }
    var detail: String {
        switch self { case .calm: return L("In 5 · Out 5"); case .sigh: return L("In 2 · +1 · Out 6"); case .focus: return "4 · 4 · 4 · 4" }
    }
    var color: Color {
        switch self {
        case .calm: return Color(red: 0.204, green: 0.702, blue: 0.494)
        case .sigh: return Color(red: 0.239, green: 0.561, blue: 0.878)
        case .focus: return Color(red: 0.478, green: 0.333, blue: 0.910)
        }
    }
    var symbol: String {
        switch self { case .calm: return "water.waves"; case .sigh: return "chevron.up"; case .focus: return "square" }
    }
    var steps: [BreathStep] {
        let inhale = { (s: Double) in BreathStep(kind: .inhale, label: L("In"), word: L("Breathe in"), seconds: s) }
        let exhale = { (s: Double) in BreathStep(kind: .exhale, label: L("Out"), word: L("Breathe out"), seconds: s) }
        let hold = BreathStep(kind: .hold, label: L("Hold"), word: L("Hold"), seconds: 4)
        switch self {
        case .calm: return [inhale(5), exhale(5)]
        case .sigh: return [inhale(2), BreathStep(kind: .top, label: "+", word: L("One more sip"), seconds: 1), exhale(6)]
        case .focus: return [inhale(4), hold, exhale(4), hold]
        }
    }
    var cycle: Double { steps.reduce(0) { $0 + $1.seconds } }
    /// Where the dot sits along the shape at the end of each step.
    var ends: [Double] { self == .sigh ? PeakShape.ends : [0.25, 0.5, 0.75, 1] }

    /// Step index and how far into it (0...1), `t` seconds into the session.
    func step(at t: Double) -> (index: Int, progress: Double) {
        var x = t.truncatingRemainder(dividingBy: cycle)
        for (i, s) in steps.enumerated() {
            if x < s.seconds { return (i, x / s.seconds) }
            x -= s.seconds
        }
        return (steps.count - 1, 1)
    }

    /// Wave level / square size, 0 (empty) to 1 (full), eased like a breath.
    func level(at t: Double, reduceMotion: Bool) -> Double {
        let (index, f) = step(at: t)
        var level = 0.0
        for (i, s) in steps.enumerated() {
            let target: Double? = s.kind == .inhale ? (self == .sigh ? 0.72 : 1) : s.kind == .top ? 1 : s.kind == .exhale ? 0 : nil
            if i == index {
                let eased = reduceMotion ? 1 : (1 - cos(f * .pi)) / 2
                return level + ((target ?? level) - level) * eased
            }
            level = target ?? level
        }
        return level
    }

    /// 0...1 along the shape; with Reduce Motion it jumps to the end of each step.
    func position(at t: Double, reduceMotion: Bool) -> Double {
        let (i, f) = step(at: t)
        let from = i == 0 ? 0 : ends[i - 1]
        return from + (ends[i] - from) * (reduceMotion ? 1 : f)
    }
}

/// Sigh: a steep climb (In), one small step to the top (+), then a long slide down (Out). Drawn 3:2.
struct PeakShape: Shape {
    static let points: [CGPoint] = [CGPoint(x: 0.06, y: 0.92), CGPoint(x: 0.42, y: 0.38), CGPoint(x: 0.6, y: 0.2), CGPoint(x: 0.94, y: 0.92)]
    static let ends: [Double] = {
        let p = points.map { CGPoint(x: $0.x * 1.5, y: $0.y) }
        let lengths = (1..<p.count).map { hypot(p[$0].x - p[$0 - 1].x, p[$0].y - p[$0 - 1].y) }
        let total = lengths.reduce(0, +)
        return [lengths[0] / total, (lengths[0] + lengths[1]) / total, 1]
    }()
    func path(in rect: CGRect) -> Path {
        var p = Path()
        p.addLines(Self.points.map { CGPoint(x: rect.minX + $0.x * rect.width, y: rect.minY + $0.y * rect.height) })
        return p
    }
}

/// Calm: water with a gently moving wavy top, filling a circle.
struct WaterShape: Shape {
    var level: Double
    var phase: Double
    var animatableData: AnimatablePair<Double, Double> {
        get { AnimatablePair(level, phase) }
        set { level = newValue.first; phase = newValue.second }
    }
    func path(in rect: CGRect) -> Path {
        let top = rect.maxY - rect.height * (0.24 + 0.62 * level), amp = rect.height * 0.035
        var p = Path()
        p.move(to: CGPoint(x: rect.minX, y: top))
        for x in stride(from: 0, through: rect.width, by: 2) {
            p.addLine(to: CGPoint(x: rect.minX + x, y: top + amp * sin((x / rect.width * 2 + phase) * 2 * .pi)))
        }
        p.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY))
        p.addLine(to: CGPoint(x: rect.minX, y: rect.maxY))
        p.closeSubpath()
        return p
    }
}

/// Flat circle with a raised edge, filled with water to `level`. Also used by Measure.
struct BreathWave<Center: View>: View {
    let level: Double
    var phase: Double = 0
    let color: Color
    @ViewBuilder var center: () -> Center
    var body: some View {
        GeometryReader { g in
            let d = min(g.size.width, g.size.height), ring = max(4, d * 0.06)
            ZStack {
                DuoColor.edge(Circle(), color).offset(y: 3)
                Circle().fill(color)
                Circle().fill(Color(white: 0.12)).padding(ring)
                WaterShape(level: level, phase: phase).fill(color).clipShape(Circle()).padding(ring)
                center()
            }
            .frame(width: d, height: d)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }
}

/// Rounded square traced clockwise from its top-left corner, so each side (plus the corner after it) is a quarter.
struct BreathSquare: Shape {
    func path(in rect: CGRect) -> Path {
        let r = rect.width * 0.22
        var p = Path()
        p.move(to: CGPoint(x: rect.minX + r, y: rect.minY))
        p.addLine(to: CGPoint(x: rect.maxX - r, y: rect.minY))
        p.addArc(center: CGPoint(x: rect.maxX - r, y: rect.minY + r), radius: r, startAngle: .degrees(-90), endAngle: .degrees(0), clockwise: false)
        p.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY - r))
        p.addArc(center: CGPoint(x: rect.maxX - r, y: rect.maxY - r), radius: r, startAngle: .degrees(0), endAngle: .degrees(90), clockwise: false)
        p.addLine(to: CGPoint(x: rect.minX + r, y: rect.maxY))
        p.addArc(center: CGPoint(x: rect.minX + r, y: rect.maxY - r), radius: r, startAngle: .degrees(90), endAngle: .degrees(180), clockwise: false)
        p.addLine(to: CGPoint(x: rect.minX, y: rect.minY + r))
        p.addArc(center: CGPoint(x: rect.minX + r, y: rect.minY + r), radius: r, startAngle: .degrees(180), endAngle: .degrees(270), clockwise: false)
        p.closeSubpath()
        return p
    }
}

/// Flat breathing to match the iPhone: pick a length, tap a rhythm to start. Each rhythm has its own shape (Calm a
/// wave, Sigh a peak, Focus a square) and its own wrist taps, so it can be followed with eyes closed.
struct BreathingView: View {
    @EnvironmentObject var store: WatchStore
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var rhythm: BreathRhythm = .calm
    @State private var minutes = 5
    /// Breathing time before the current run, and when the current run started.
    @State private var banked: TimeInterval = 0
    @State private var startedAt: Date?
    @State private var intro = 0
    @State private var introAt = Date()
    @State private var started = false
    @State private var finished = false
    @State private var lastTap = ""
    /// Keeps the session and its taps going with the wrist down.
    @State private var runtime: WKExtendedRuntimeSession?
    private let ticker = Timer.publish(every: 0.25, on: .main, in: .common).autoconnect()
    private let small = WKInterfaceDevice.current().screenBounds.width < 180

    private var running: Bool { startedAt != nil }
    private var total: Double { Double(minutes * 60) }
    private var breaths: Int { Int(total / rhythm.cycle) }

    var body: some View {
        Group {
            if finished { done }
            else if started && !running && intro == 0 { paused }
            else if started { session }
            else { picker }
        }
        .toolbar(started && !finished ? .hidden : .automatic, for: .navigationBar)
        .navigationTitle("Breathe")
        .onReceive(ticker) { _ in tick() }
        .onDisappear { endRuntime() }
    }

    private var picker: some View {
        ScrollView {
            VStack(spacing: small ? 5 : 7) {
                HStack(spacing: 4) {
                    ForEach([1, 3, 5], id: \.self) { n in
                        Button { minutes = n } label: {
                            Text(n == minutes ? "\(n) min" : "\(n)")
                                .font(.system(size: 12, weight: .heavy, design: .rounded))
                                .foregroundStyle(n == minutes ? .white : .secondary)
                                .frame(maxWidth: .infinity, minHeight: 26)
                                .background(RoundedRectangle(cornerRadius: 10).fill(n == minutes ? BreathRhythm.calm.color : Color(white: 0.13)))
                                .background(DuoColor.edge(RoundedRectangle(cornerRadius: 10), n == minutes ? BreathRhythm.calm.color : Color(white: 0.13)).offset(y: 3))
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("\(n) minute\(n == 1 ? "" : "s")")
                        .accessibilityAddTraits(n == minutes ? .isSelected : [])
                    }
                }
                .padding(.bottom, 3)
                ForEach(BreathRhythm.allCases) { item in
                    Button { start(item) } label: {
                        HStack(spacing: 8) {
                            Image(systemName: item.symbol).font(.system(size: 13, weight: .heavy)).foregroundStyle(.white)
                                .frame(width: 26, height: 26)
                                .background(RoundedRectangle(cornerRadius: 8).fill(item.color))
                                .background(DuoColor.edge(RoundedRectangle(cornerRadius: 8), item.color).offset(y: 2))
                            VStack(alignment: .leading, spacing: 0) {
                                Text(item.name).font(.system(size: 14, weight: .heavy, design: .rounded))
                                Text(item.detail).font(.system(size: 10, weight: .bold, design: .rounded)).foregroundStyle(.secondary)
                                    .lineLimit(1).minimumScaleFactor(0.8)
                            }
                            Spacer(minLength: 0)
                        }
                        .padding(.horizontal, 8).padding(.vertical, 6)
                        .background(RoundedRectangle(cornerRadius: 13).fill(Color(white: 0.13)))
                        .background(RoundedRectangle(cornerRadius: 13).fill(Color(white: 0.06)).offset(y: 4))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Start \(item.name), \(item.detail), \(minutes) minutes")
                }
            }
            .padding(.horizontal, 2)
        }
    }

    private var session: some View {
        TimelineView(.animation(minimumInterval: 1.0 / 30, paused: !running || reduceMotion)) { context in
            let t = elapsed(at: context.date)
            let (index, _) = rhythm.step(at: t)
            let step = rhythm.steps[index]
            let size: CGFloat = small ? 82 : 100
            VStack(spacing: small ? 4 : 6) {
                HStack(spacing: 6) {
                    Button { reset() } label: {
                        Image(systemName: "xmark").font(.system(size: 13, weight: .heavy)).foregroundStyle(.secondary)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("End session")
                    GeometryReader { g in
                        ZStack(alignment: .leading) {
                            Capsule().fill(Color(white: 0.17))
                            Capsule().fill(rhythm.color).frame(width: max(7, g.size.width * min(1, t / total)))
                        }
                    }
                    .frame(height: 7)
                    let left = max(0, Int(total - t))
                    Text(String(format: "%d:%02d", left / 60, left % 60))
                        .font(.system(size: 12, weight: .heavy, design: .rounded)).monospacedDigit().foregroundStyle(rhythm.color)
                }
                .padding(.horizontal, 10)
                Spacer(minLength: 0)
                Button { pause() } label: { shape(at: t, step: step, size: size).contentShape(Rectangle()) }
                    .buttonStyle(.plain)
                    .accessibilityLabel(intro > 0 ? L("Get ready") : step.word + ". " + L("Tap to pause."))
                Text(intro > 0 ? L("Get ready") : step.word)
                    .font(.system(size: small ? 15 : 17, weight: .heavy, design: .rounded)).lineLimit(1).minimumScaleFactor(0.8)
                stepBar(current: intro > 0 ? -1 : index)
            }
            .padding(.horizontal, 4)
        }
    }

    @ViewBuilder private func shape(at t: Double, step: BreathStep, size: CGFloat) -> some View {
        let count = intro > 0 ? "\(intro)" : step.kind == .top ? "+" : "\(Int(ceil(step.seconds - rhythm.step(at: t).progress * step.seconds)))"
        let level = intro > 0 ? 0 : rhythm.level(at: t, reduceMotion: reduceMotion)
        let pos = intro > 0 ? 0 : rhythm.position(at: t, reduceMotion: reduceMotion)
        let label = Text(count).font(.system(size: size * 0.36, weight: .heavy, design: .rounded)).monospacedDigit()
        switch rhythm {
        case .calm:
            BreathWave(level: level, phase: reduceMotion ? 0 : t * 0.25, color: rhythm.color) { label.foregroundStyle(.white).shadow(color: .black.opacity(0.35), radius: 2) }
                .frame(width: size, height: size)
        case .sigh:
            let rect = CGRect(x: 0, y: 0, width: size * 1.5, height: size)
            ZStack(alignment: .topTrailing) {
                PeakShape().stroke(Color(white: 0.17), style: StrokeStyle(lineWidth: 9, lineCap: .round, lineJoin: .round))
                PeakShape().trim(from: 0, to: pos).stroke(rhythm.color, style: StrokeStyle(lineWidth: 9, lineCap: .round, lineJoin: .round))
                dot(PeakShape().path(in: rect), pos)
                label.font(.system(size: size * 0.3, weight: .heavy, design: .rounded)).padding(.top, 2)
            }
            .frame(width: rect.width, height: rect.height)
        case .focus:
            let rect = CGRect(x: 0, y: 0, width: size, height: size)
            ZStack {
                BreathSquare().stroke(Color(white: 0.17), lineWidth: 8)
                BreathSquare().trim(from: 0, to: pos).stroke(rhythm.color, style: StrokeStyle(lineWidth: 8, lineCap: .round))
                let inner = size * (0.34 + 0.2 * level)
                ZStack {
                    DuoColor.edge(RoundedRectangle(cornerRadius: inner * 0.22), rhythm.color).offset(y: 3)
                    RoundedRectangle(cornerRadius: inner * 0.22).fill(rhythm.color)
                    label.font(.system(size: size * 0.24, weight: .heavy, design: .rounded)).foregroundStyle(.white)
                }
                .frame(width: inner, height: inner)
                dot(BreathSquare().path(in: rect), pos)
            }
            .frame(width: size, height: size)
        }
    }

    private func dot(_ path: Path, _ pos: Double) -> some View {
        let p = path.trimmedPath(from: 0, to: max(0.001, pos)).currentPoint ?? .zero
        return ZStack {
            Circle().fill(Color.white).frame(width: 13, height: 13)
            Circle().fill(rhythm.color).frame(width: 5, height: 5)
        }
        .background(DuoColor.edge(Circle(), rhythm.color).frame(width: 13, height: 13).offset(y: 2))
        .position(p)
    }

    private func stepBar(current: Int) -> some View {
        GeometryReader { g in
            let steps = rhythm.steps, gap: CGFloat = 3
            let unit = (g.size.width - gap * CGFloat(steps.count - 1)) / rhythm.cycle
            HStack(spacing: gap) {
                ForEach(Array(steps.enumerated()), id: \.offset) { i, s in
                    Text(s.kind == .top ? "+" : "\(s.label) \(Int(s.seconds))")
                        .font(.system(size: 9, weight: .heavy, design: .rounded)).lineLimit(1).minimumScaleFactor(0.6)
                        .foregroundStyle(i <= current ? .white : .secondary)
                        .frame(width: unit * s.seconds, height: 17)
                        .background(RoundedRectangle(cornerRadius: 6).fill(i == current ? rhythm.color : i < current ? rhythm.color.opacity(0.4) : Color(white: 0.13)))
                }
            }
        }
        .frame(height: 17)
        .accessibilityHidden(true)
    }

    private var paused: some View {
        VStack(spacing: small ? 6 : 8) {
            Image(systemName: "pause.fill").font(.system(size: 18, weight: .heavy))
                .frame(width: 44, height: 44)
                .background(Circle().fill(Color(white: 0.17)))
            Text("Paused").font(.system(size: 15, weight: .heavy, design: .rounded))
            Button("Resume") { startedAt = Date(); beginRuntime() }.buttonStyle(DuoButtonStyle(color: rhythm.color))
            Button("End") { reset() }.buttonStyle(DuoButtonStyle(color: Color(white: 0.25)))
        }
        .padding(.horizontal, 6)
    }

    private var done: some View {
        ScrollView {
            VStack(spacing: 6) {
                Image(systemName: "star.fill").font(.system(size: small ? 22 : 26, weight: .heavy)).foregroundStyle(.white)
                    .frame(width: small ? 44 : 52, height: small ? 44 : 52)
                    .background(Circle().fill(Color(red: 1, green: 0.77, blue: 0.19)))
                    .background(DuoColor.edge(Circle(), Color(red: 1, green: 0.77, blue: 0.19)).offset(y: 4))
                    .padding(.bottom, 4)
                Text("Nice! \(breaths) breaths").font(.system(size: small ? 15 : 17, weight: .heavy, design: .rounded))
                    .foregroundStyle(BreathRhythm.calm.color).lineLimit(1).minimumScaleFactor(0.8)
                Text("\(rhythm.name) · \(minutes) min").font(.system(size: 11, weight: .bold, design: .rounded)).foregroundStyle(.secondary)
                Button("Done") { reset() }.buttonStyle(DuoButtonStyle(color: BreathRhythm.calm.color)).padding(.top, 4)
            }
        }
    }

    private func elapsed(at date: Date) -> TimeInterval {
        banked + (startedAt.map { date.timeIntervalSince($0) } ?? 0)
    }

    private func start(_ item: BreathRhythm) {
        rhythm = item
        banked = 0
        finished = false
        started = true
        intro = 3
        introAt = Date()
        lastTap = ""
        beginRuntime()
    }

    private func beginRuntime() {
        guard runtime == nil else { return }
        let session = WKExtendedRuntimeSession()
        session.start()
        runtime = session
    }

    private func endRuntime() {
        if let runtime, runtime.state == .running || runtime.state == .scheduled { runtime.invalidate() }
        runtime = nil
    }

    private func pause() {
        if intro > 0 { reset(); return }
        guard let startedAt else { return }
        banked += Date().timeIntervalSince(startedAt)
        self.startedAt = nil
        endRuntime()
    }

    private func tick() {
        let now = Date()
        if intro > 0 {
            let left = 3 - Int(now.timeIntervalSince(introAt))
            if left <= 0 { intro = 0; startedAt = now } else { intro = left }
            return
        }
        guard running else { return }
        let t = elapsed(at: now)
        if t >= total {
            startedAt = nil
            banked = 0
            finished = true
            endRuntime()
            store.sessionsCompleted += 1
            WKInterfaceDevice.current().play(.success)
            return
        }
        hapticTick(t)
    }

    /// In: an "up" tap, then a tap each second. +: two quick taps. Hold: still. Out: a "down" tap, then one every 1.5 s.
    private func hapticTick(_ t: Double) {
        let (i, f) = rhythm.step(at: t)
        let step = rhythm.steps[i]
        let interval: Double = step.kind == .exhale ? 1.5 : 1
        let slot = step.kind == .hold || step.kind == .top ? 0 : Int(f * step.seconds / interval)
        let key = "\(Int(t / rhythm.cycle))-\(i)-\(slot)"
        guard key != lastTap else { return }
        lastTap = key
        let device = WKInterfaceDevice.current()
        switch step.kind {
        case .inhale: device.play(slot == 0 ? .directionUp : .click)
        case .exhale: device.play(slot == 0 ? .directionDown : .click)
        case .top:
            device.play(.click)
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.18) { device.play(.click) }
        case .hold: break
        }
    }

    private func reset() {
        startedAt = nil
        banked = 0
        intro = 0
        started = false
        finished = false
        lastTap = ""
        endRuntime()
    }
}
