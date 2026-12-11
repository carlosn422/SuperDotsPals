import SwiftUI
import HealthKit
import WatchKit

/// "Measure now": a ~60 s guided breathing session (HKWorkoutSession, mind & body) that collects heart rate
/// and picks up a fresh HRV sample when Apple Watch records one, then scores it like the iPhone.
@MainActor
final class StressMeasurement: NSObject, ObservableObject, HKWorkoutSessionDelegate, HKLiveWorkoutBuilderDelegate {
    enum Phase: Equatable { case idle, measuring, analyzing, result, calibrating, failed(String) }
    struct Result: Equatable {
        let score: Int
        let heartRate: Int?
        let hrv: Int
        let hrvFresh: Bool
        var level: StressLevel { StressEngine.level(for: score) }
    }

    static let duration: TimeInterval = 60
    @Published var phase: Phase = .idle
    @Published var elapsed: TimeInterval = 0
    @Published var heartRate: Double?
    @Published var result: Result?
    private let monitor = HealthStressMonitor.shared
    private var session: HKWorkoutSession?
    private var builder: HKLiveWorkoutBuilder?
    private var heartRates: [Double] = []
    private var startedAt = Date()
    private var timer: Task<Void, Never>?

    func start() async {
        guard HKHealthStore.isHealthDataAvailable() else { phase = .failed("Health data isn't available on this watch."); return }
        guard await monitor.requestAuthorization() else { phase = .failed("Allow Health access in Settings to measure."); return }
        heartRates = []; heartRate = nil; result = nil; elapsed = 0
        startedAt = Date()
        let config = HKWorkoutConfiguration()
        config.activityType = .mindAndBody
        config.locationType = .indoor
        do {
            let session = try HKWorkoutSession(healthStore: monitor.store, configuration: config)
            let builder = session.associatedWorkoutBuilder()
            builder.dataSource = HKLiveWorkoutDataSource(healthStore: monitor.store, workoutConfiguration: config)
            session.delegate = self
            builder.delegate = self
            self.session = session; self.builder = builder
            session.startActivity(with: startedAt)
            try await builder.beginCollection(at: startedAt)
        } catch {
            NSLog("[Measure] Could not start session: %@", error.localizedDescription)
            // Still score from the latest readings if a session can't start (e.g. another workout is running).
        }
        phase = .measuring
        WKInterfaceDevice.current().play(.start)
        timer = Task { [weak self] in
            while let self, !Task.isCancelled, self.elapsed < Self.duration {
                try? await Task.sleep(for: .milliseconds(250))
                self.elapsed = Date().timeIntervalSince(self.startedAt)
            }
            if let self, !Task.isCancelled { await self.finish() }
        }
    }

    func cancel() {
        timer?.cancel(); timer = nil
        endSession()
        phase = .idle
    }

    private func endSession() {
        guard let session else { return }
        session.end()
        // Nothing is saved to Apple Health: the session only keeps the heart-rate sensor active.
        builder?.discardWorkout()
        self.session = nil; self.builder = nil
    }

    private func finish() async {
        endSession()
        phase = .analyzing
        WKInterfaceDevice.current().play(.success)
        let now = Date()
        let since = now.addingTimeInterval(-(StressEngine.baselineDays + 2) * 86400)
        async let series = monitor.history(since: since)
        async let sessionHR = monitor.samples(monitor.heartRateType, unit: HealthStressMonitor.bpm, since: startedAt, until: now)
        let ((hrv, rhr), hr) = await (series, sessionHR)
        // Prefer an HRV sample recorded during/just before this session; otherwise the newest one from the last 24 h.
        guard let latestHRV = hrv.last(where: { now.timeIntervalSince($0.date) < 24 * 3600 }) else {
            phase = .failed("No recent HRV yet. Apple Watch records HRV in the background; wear it snugly and try again later.")
            return
        }
        let hrvFresh = latestHRV.date >= startedAt.addingTimeInterval(-300)
        guard let baseline = StressEngine.hrvBaseline(hrv, before: latestHRV.date) else { phase = .calibrating; return }
        let sessionRates = heartRates.isEmpty ? hr.map(\.value) : heartRates
        let currentRate = StressEngine.median(sessionRates)
        let rhrInput = currentRate ?? rhr.last(where: { now.timeIntervalSince($0.date) < 36 * 3600 })?.value
        let rhrBase = StressEngine.median(rhr.filter { $0.date >= now.addingTimeInterval(-StressEngine.baselineDays * 86400) }.map(\.value))
        let score = StressEngine.score(hrv: latestHRV.value, hrvBaseline: baseline, rhr: rhrInput, rhrBaseline: rhrBase)
        result = Result(score: score, heartRate: currentRate.map { Int($0.rounded()) }, hrv: Int(latestHRV.value.rounded()), hrvFresh: hrvFresh)
        phase = .result
        if WatchStressStore.offer(StressReading(score: score, at: now, source: .measure)) {
            await WatchThemeSync.shared.uploadStress(score: score, at: now, key: "watch-measure-\(Int(now.timeIntervalSince1970))")
        }
    }

    nonisolated func workoutSession(_ workoutSession: HKWorkoutSession, didChangeTo toState: HKWorkoutSessionState, from fromState: HKWorkoutSessionState, date: Date) {}
    nonisolated func workoutSession(_ workoutSession: HKWorkoutSession, didFailWithError error: Error) {
        NSLog("[Measure] Session failed: %@", error.localizedDescription)
    }
    nonisolated func workoutBuilderDidCollectEvent(_ workoutBuilder: HKLiveWorkoutBuilder) {}
    nonisolated func workoutBuilder(_ workoutBuilder: HKLiveWorkoutBuilder, didCollectDataOf collectedTypes: Set<HKSampleType>) {
        let type = HKQuantityType(.heartRate)
        guard collectedTypes.contains(type),
              let bpm = workoutBuilder.statistics(for: type)?.mostRecentQuantity()?.doubleValue(for: HealthStressMonitor.bpm) else { return }
        Task { @MainActor in
            self.heartRate = bpm
            self.heartRates.append(bpm)
        }
    }
}

/// The heart opens this: a stress check or a breathing exercise.
struct CalmChoiceView: View {
    private let accent = WatchTheme.loadSaved().accent

    var body: some View {
        VStack(spacing: 10) {
            NavigationLink { MeasureNowView() } label: {
                ChoiceCard(symbol: "heart.fill", color: accent, title: "Measure", detail: "1-min stress check")
            }
            .buttonStyle(PressCardStyle())
            NavigationLink { BreathingView() } label: {
                ChoiceCard(symbol: "water.waves", color: BreathRhythm.calm.color, title: "Breathe", detail: "Calm · Sigh · Focus")
            }
            .buttonStyle(PressCardStyle())
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .padding(.horizontal, 2)
    }

    private struct ChoiceCard: View {
        let symbol: String, color: Color, title: String, detail: String
        private let small = WKInterfaceDevice.current().screenBounds.width < 180
        var body: some View {
            HStack(spacing: 8) {
                Image(systemName: symbol).font(.system(size: small ? 15 : 17, weight: .heavy)).foregroundStyle(.white)
                    .frame(width: small ? 32 : 36, height: small ? 32 : 36)
                    .background(Circle().fill(color))
                    .background(DuoColor.edge(Circle(), color).offset(y: 2.5))
                VStack(alignment: .leading, spacing: 1) {
                    Text(title).font(.system(size: small ? 15 : 16, weight: .heavy, design: .rounded))
                    Text(detail).font(.system(size: 10, weight: .bold, design: .rounded)).foregroundStyle(.secondary)
                        .lineLimit(1).minimumScaleFactor(0.75)
                }
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 9).frame(minHeight: small ? 56 : 64)
            .accessibilityElement(children: .combine)
        }
    }

    private struct PressCardStyle: ButtonStyle {
        func makeBody(configuration: Configuration) -> some View {
            let pressed = configuration.isPressed
            configuration.label
                .background(RoundedRectangle(cornerRadius: 16).fill(Color(white: 0.13)))
                .background(RoundedRectangle(cornerRadius: 16).fill(Color(white: 0.06)).offset(y: pressed ? 0 : 4))
                .offset(y: pressed ? 4 : 0)
                .contentShape(RoundedRectangle(cornerRadius: 16))
                .animation(.easeOut(duration: 0.08), value: pressed)
        }
    }
}

struct MeasureNowView: View {
    @StateObject private var measurement = StressMeasurement()
    @Environment(\.dismiss) private var dismiss
    private let purple = WatchTheme.loadSaved().accent

    var body: some View {
        Group {
            switch measurement.phase {
            case .idle, .measuring:
                // One screen, no scrolling while you breathe: Start and Stop sit inside the square.
                VStack(spacing: 6) {
                    if measurement.phase == .measuring {
                        BreathingPacer(elapsed: measurement.elapsed) {
                            centerButton("stop.fill", label: "Stop") { measurement.cancel() }
                        }
                        Text(measurement.heartRate.map { "\(Int($0.rounded())) bpm" } ?? L("Reading heart rate…"))
                            .font(.caption2).foregroundStyle(.secondary).monospacedDigit()
                        ProgressView(value: min(measurement.elapsed, StressMeasurement.duration), total: StressMeasurement.duration)
                            .tint(purple).padding(.horizontal, 12)
                    } else {
                        BreathWave(level: 0.3, color: BreathingPacer<EmptyView>.green) {
                            centerButton("play.fill", label: "Start") { Task { await measurement.start() } }
                        }
                        .frame(width: BreathingPacer<EmptyView>.size, height: BreathingPacer<EmptyView>.size)
                        Text("Measure now").font(.caption.weight(.semibold))
                        Text("Sit still and breathe with the wave for one minute.")
                            .font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .padding(.horizontal, 4)
            default:
                ScrollView {
                    VStack(spacing: 8) {
                        switch measurement.phase {
                        case .analyzing:
                            ProgressView().tint(purple)
                            Text("Checking your readings…").font(.caption2)
                        case .result:
                            if let r = measurement.result { ResultCard(result: r) }
                            Button("Done") { dismiss() }.buttonStyle(DuoButtonStyle(color: purple))
                        case .calibrating:
                            AnimatedMoodMascot(mood: "Calm", size: 70, isActive: false)
                            Text("Calibrating").font(.headline)
                            Text("MoodPals needs about 3 days of HRV readings to learn your usual. Keep wearing your watch.")
                                .font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center)
                            Button("Done") { dismiss() }
                        case .failed(let message):
                            Image(systemName: "heart.text.square").font(.title2).foregroundStyle(.secondary)
                            Text(message).font(.caption2).multilineTextAlignment(.center)
                            Button("Done") { dismiss() }
                        default:
                            EmptyView()
                        }
                    }
                    .padding(.horizontal, 4)
                }
            }
        }
        .navigationTitle("Measure")
        .onDisappear { if measurement.phase == .measuring { measurement.cancel() } }
    }

    private func centerButton(_ symbol: String, label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol).font(.system(size: 18, weight: .bold)).foregroundStyle(.white)
                .frame(width: 46, height: 46).background(Circle().fill(purple))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }
}

/// Same look as the iPhone Calm breathing: water fills the circle on the breath in and drains on the breath out.
/// Six breaths a minute: 4 s in, 6 s out.
struct BreathingPacer<Center: View>: View {
    static var size: CGFloat { 96 }
    static var green: Color { BreathRhythm.calm.color }
    let elapsed: TimeInterval
    @ViewBuilder var center: () -> Center
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var start = Date()

    private func level(_ t: TimeInterval) -> Double {
        let c = t.truncatingRemainder(dividingBy: 10)
        let f = reduceMotion ? 1 : (c < 4 ? c / 4 : (c - 4) / 6)
        let eased = (1 - cos(f * .pi)) / 2
        return c < 4 ? eased : 1 - eased
    }

    var body: some View {
        TimelineView(.animation(minimumInterval: 1.0 / 30, paused: reduceMotion)) { context in
            let t = reduceMotion ? elapsed : context.date.timeIntervalSince(start)
            VStack(spacing: 4) {
                BreathWave(level: level(t), phase: reduceMotion ? 0 : t * 0.25, color: Self.green) { center() }
                    .frame(width: Self.size, height: Self.size)
                Text(L(t.truncatingRemainder(dividingBy: 10) < 4 ? "Breathe in" : "Breathe out")).font(.caption.weight(.semibold))
            }
        }
        // Follows the measurement clock, so the last breath ends with the reading.
        .onAppear { start = Date().addingTimeInterval(-elapsed) }
        .onChange(of: elapsed) { _, e in start = Date().addingTimeInterval(-e) }
    }
}

private struct ResultCard: View {
    let result: StressMeasurement.Result
    var body: some View {
        VStack(spacing: 4) {
            AnimatedMoodMascot(mood: WatchTheme.loadSaved().face(result.level), size: 78)
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Text(result.level.label).font(.headline).foregroundStyle(stressTint(result.score))
                Text("\(result.score)").font(.title3.weight(.bold)).monospacedDigit()
            }
            Text(result.level.summary).font(.caption2).multilineTextAlignment(.center)
            Text([result.heartRate.map { "\($0) bpm" }, "HRV \(result.hrv) ms\(result.hrvFresh ? "" : L(" (latest)"))"].compactMap { $0 }.joined(separator: " · "))
                .font(.system(size: 10)).foregroundStyle(.secondary)
            Text("Wellness estimate, not a medical measurement.").font(.system(size: 9)).foregroundStyle(.secondary)
        }
    }
}

func stressTint(_ score: Int?) -> Color {
    guard let s = score else { return .gray }
    if s < 35 { return Color(red: 0.30, green: 0.73, blue: 0.50) }
    if s < 60 { return Color(red: 0.54, green: 0.61, blue: 0.94) }
    if s < 80 { return Color(red: 0.95, green: 0.65, blue: 0.44) }
    return Color(red: 0.93, green: 0.44, blue: 0.53)
}
