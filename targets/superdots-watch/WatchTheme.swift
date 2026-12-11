import SwiftUI
import WidgetKit

/// Watch themes are colours (keep in sync with WatchThemesScreen.tsx and StressComplication.swift).
/// Each stress level shows a MoodPal face; a future character theme only needs its own `faces`.
struct WatchTheme: Identifiable, Equatable {
    let id: String
    let label: String
    let accent: Color
    /// AnimatedMoodMascot mood shown for each stress level (same mapping as STRESS_LEVELS in StressEngine.ts).
    var faces: [StressLevel: String] = [.great: "Calm", .normal: "Joyful", .elevated: "Anxious", .overload: "Angry"]

    func face(_ level: StressLevel) -> String { faces[level] ?? level.mascotMood }

    static let all: [WatchTheme] = [
        WatchTheme(id: "purple", label: "Purple", accent: Color(red: 0.44, green: 0.22, blue: 0.91)),
        WatchTheme(id: "pink", label: "Pink", accent: Color(red: 0.91, green: 0.42, blue: 0.54)),
        WatchTheme(id: "blue", label: "Blue", accent: Color(red: 0.28, green: 0.55, blue: 0.85)),
        WatchTheme(id: "gold", label: "Gold", accent: Color(red: 0.89, green: 0.64, blue: 0.15)),
        WatchTheme(id: "green", label: "Green", accent: Color(red: 0.23, green: 0.66, blue: 0.52)),
        WatchTheme(id: "teal", label: "Teal", accent: Color(red: 0.17, green: 0.70, blue: 0.69)),
        WatchTheme(id: "orange", label: "Orange", accent: Color(red: 0.94, green: 0.48, blue: 0.25)),
        WatchTheme(id: "red", label: "Red", accent: Color(red: 0.88, green: 0.31, blue: 0.37)),
    ]
    private static let legacy = ["bloop": "purple", "poppy": "pink", "mochi": "blue", "zuzu": "gold", "nori": "green"]
    static func named(_ id: String?) -> WatchTheme {
        let key = id.map { legacy[$0] ?? $0 }
        return all.first { $0.id == key } ?? all[0]
    }

    // Shared with the complication through the watch App Group.
    private static let key = "watchTheme"
    static func loadSaved() -> WatchTheme { named(UserDefaults(suiteName: WatchStressStore.appGroup)?.string(forKey: key)) }
    static func save(_ id: String) {
        UserDefaults(suiteName: WatchStressStore.appGroup)?.set(id, forKey: key)
        WidgetCenter.shared.reloadAllTimelines()
    }
}

/// Same look as the iPhone's chunky buttons: solid colour with a darker edge underneath that presses down on tap.
enum DuoColor {
    static let green = Color(red: 0.20, green: 0.70, blue: 0.49)
    static let greenEdge = Color(red: 0.12, green: 0.48, blue: 0.33)
    /// The darker underside of a 3D button (Color.mix needs watchOS 11, so darken with a black overlay).
    static func edge<S: Shape>(_ shape: S, _ c: Color) -> some View { shape.fill(c).overlay(shape.fill(Color.black.opacity(0.35))) }
}

struct DuoButtonStyle: ButtonStyle {
    var color: Color = DuoColor.green
    var compact = false
    func makeBody(configuration: Configuration) -> some View { DuoLabel(configuration: configuration, color: color, compact: compact) }
    private struct DuoLabel: View {
        let configuration: ButtonStyleConfiguration
        let color: Color
        let compact: Bool
        @Environment(\.isEnabled) private var isEnabled
        var body: some View {
            let pressed = configuration.isPressed
            configuration.label
                .font(.system(size: compact ? 14 : 16, weight: .bold, design: .rounded))
                .foregroundStyle(.white)
                .lineLimit(1).minimumScaleFactor(0.75)
                .padding(.horizontal, compact ? 16 : 10)
                .frame(maxWidth: compact ? nil : .infinity, minHeight: compact ? 36 : 44)
                .background(Capsule().fill(color))
                .background(DuoColor.edge(Capsule(), color).offset(y: pressed ? 0 : 3))
                .offset(y: pressed ? 3 : 0)
                .opacity(isEnabled ? 1 : 0.45)
                .contentShape(Capsule())
                .animation(.easeOut(duration: 0.08), value: pressed)
        }
    }
}

/// Round icon bubble with the same 3D edge, for the small watch shortcuts.
struct DuoBubble: View {
    let systemName: String
    let color: Color
    var size: CGFloat = 30
    var body: some View {
        Image(systemName: systemName)
            .font(.system(size: size * 0.44, weight: .bold))
            .foregroundStyle(.white)
            .frame(width: size, height: size)
            .background(Circle().fill(color))
            .background(DuoColor.edge(Circle(), color).offset(y: 2.5))
    }
}

/// Round theme-coloured bubble with a heart that gently beats (still with Reduce Motion).
struct PulsingHeartBubble: View {
    let color: Color
    var size: CGFloat = 34
    var active = true
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var beat = false
    var body: some View {
        Image(systemName: "heart.fill")
            .font(.system(size: size * 0.46, weight: .bold))
            .foregroundStyle(.white)
            .scaleEffect(beat ? 1.16 : 1)
            .frame(width: size, height: size)
            .background(Circle().fill(color))
            .background(DuoColor.edge(Circle(), color).offset(y: 2.5))
            .onAppear { if active { start() } }
            .onChange(of: active) { _, on in on ? start() : stop() }
    }

    private func start() {
        guard !reduceMotion else { return }
        withAnimation(.easeInOut(duration: 0.5).repeatForever(autoreverses: true)) { beat = true }
    }

    private func stop() {
        withAnimation(.easeOut(duration: 0.2)) { beat = false }
    }
}

/// Round theme-coloured button for the top bar (close, device).
struct TopBarBubble: View {
    let systemName: String
    var body: some View {
        Image(systemName: systemName)
            .font(.system(size: 13, weight: .bold))
            .foregroundStyle(.white)
            .frame(width: 30, height: 30)
            .background(Circle().fill(WatchTheme.loadSaved().accent))
            .contentShape(Circle())
    }
}

/// Replaces a sheet's grey close button with a theme-coloured one.
private struct ThemedClose: ViewModifier {
    @Environment(\.dismiss) private var dismiss
    func body(content: Content) -> some View {
        content.toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button { dismiss() } label: { TopBarBubble(systemName: "xmark") }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Close")
            }
        }
    }
}

extension View {
    func themedClose() -> some View { modifier(ThemedClose()) }
}

/// Colour-only theme picker.
struct WatchThemePicker: View {
    @EnvironmentObject private var store: WatchStore
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        ScrollView {
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 4), spacing: 10) {
                ForEach(WatchTheme.all) { theme in
                    Button {
                        store.applyTheme(theme.id)
                        Task { try? await WatchThemeSync.shared.saveTheme(theme.id) }
                        dismiss()
                    } label: {
                        ZStack {
                            Circle().fill(theme.accent).frame(width: 34, height: 34)
                            if theme.id == store.theme.id { Image(systemName: "checkmark").font(.system(size: 14, weight: .bold)).foregroundStyle(.white) }
                        }
                        .overlay(Circle().stroke(.white, lineWidth: theme.id == store.theme.id ? 2 : 0).frame(width: 40, height: 40))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(theme.label + (theme.id == store.theme.id ? L(", selected") : ""))
                }
            }
            .padding(.top, 6)
        }
        .navigationTitle("Colour")
    }
}

/// Shown while a new theme (picked here or on the iPhone) is being applied.
struct ThemeApplyingView: View {
    let theme: WatchTheme
    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            RadialGradient(colors: [theme.accent.opacity(0.55), .clear], center: .top, startRadius: 4, endRadius: 170).ignoresSafeArea()
            VStack(spacing: 10) {
                ProgressView().tint(theme.accent).scaleEffect(1.2)
                Text("Updating your theme…").font(.system(size: 13, weight: .semibold))
                Circle().fill(theme.accent).frame(width: 18, height: 18)
            }
        }
        .transition(.opacity)
    }
}

/// The watch app's view of SharedMoodStore (SharedMoodState.swift), which the
/// watch-face complications read through the App Group. Posts `.moodPalsMoodChanged` when the mood changes.
enum WatchMoodStore {
    @discardableResult
    static func save(_ mood: String, at date: Date, if condition: SharedMoodStore.Condition) -> SharedMoodState? {
        guard let state = SharedMoodStore.save(mood, at: date, if: condition) else { return nil }
        NotificationCenter.default.post(name: .moodPalsMoodChanged, object: nil)
        return state
    }
    @discardableResult
    static func followHealth(at date: Date) -> Bool {
        guard SharedMoodStore.followHealth(at: date) else { return false }
        NotificationCenter.default.post(name: .moodPalsMoodChanged, object: nil)
        return true
    }
    static func clear() {
        SharedMoodStore.clear()
        NotificationCenter.default.post(name: .moodPalsMoodChanged, object: nil)
    }
    /// "Calm" only when nothing has been saved on this watch yet.
    static func loadMood() -> String { SharedMoodStore.load()?.mood ?? "Calm" }
    static func loadDate() -> Date { SharedMoodStore.load()?.updatedAt ?? Date(timeIntervalSince1970: 0) }

    static func isManual(_ setAt: Date, now: Date = Date()) -> Bool { SharedMoodStore.isManual(setAt, now: now) }
    static func display(manual: String, setAt: Date, stress: StressReading?, now: Date = Date()) -> String {
        SharedMoodStore.display(manual: manual, setAt: setAt, stressScore: stress?.score, stressAt: stress?.at, now: now)
    }
}

extension Notification.Name {
    static let moodPalsMoodChanged = Notification.Name("moodPalsMoodChanged")
}
