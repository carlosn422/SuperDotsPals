import SwiftUI
import WidgetKit
import WatchKit
import WatchConnectivity
import UserNotifications

/// Parent remote control for Family Screen Break. The paired iPhone owns the timer and enforcement;
/// this watch only shows the last state the iPhone confirmed and sends commands it must acknowledge.
struct WatchBreakChild: Identifiable, Hashable {
    let id: String
    let name: String
}

struct WatchBreakSession: Equatable {
    let id: String
    let childId: String
    let childName: String
    /// active | restricted | released | canceled
    let status: String
    let startedAt: Date
    let deadline: Date
    let version: Int

    /// A timer that ran out is no longer shown as a timer: it's the red lock on the Lock page.
    var isRunning: Bool { status == "active" && deadline > Date() }
    /// Apps are locked by a timer that ran out (the iPhone may not have confirmed it yet).
    var isLocked: Bool { status == "restricted" || (status == "active" && deadline <= Date()) }
}

/// "Time is up" notification category with an Unlock button; tapping it or Unlock opens the Lock page.
enum ScreenBreakNotifications {
    static let endedCategory = "moodpals.screenBreak.ended"
    static let unlockAction = "moodpals.screenBreak.unlock"

    static func registerCategories() {
        let unlock = UNNotificationAction(identifier: unlockAction, title: "Unlock", options: [.foreground])
        let ended = UNNotificationCategory(identifier: endedCategory, actions: [unlock], intentIdentifiers: [])
        let center = UNUserNotificationCenter.current()
        center.getNotificationCategories { existing in
            center.setNotificationCategories(existing.filter { $0.identifier != endedCategory }.union([ended]))
        }
    }
}

@MainActor
final class WatchScreenBreakStore: ObservableObject {
    static let shared = WatchScreenBreakStore()
    @Published private(set) var children: [WatchBreakChild] = []
    @Published private(set) var session: WatchBreakSession?
    @Published private(set) var allowed = false
    @Published private(set) var authorized = false
    @Published private(set) var selectionCount = 0
    /// Apps paused from the watch's Lock button (no timer).
    @Published private(set) var manualLock = false
    @Published private(set) var addTimeOptions = [5, 10, 15, 30]
    @Published private(set) var confirmedAt: Date?
    /// The command waiting for the iPhone's confirmation.
    @Published private(set) var pending: String?
    @Published var error: String?
    /// Bumped to send the Screen Break home back to its root (after Start or Stop).
    @Published var navReset = 0
    @Published private(set) var openRequest = 0
    private var stateAt: Double = 0
    private let storageKey = "screenBreak.lastState"
    private let warnId = "moodpals.screenBreak.warning"
    private let endId = "moodpals.screenBreak.ended"

    init() {
        if let saved = UserDefaults.standard.dictionary(forKey: storageKey) { apply(saved, persist: false) }
    }

    /// State from the iPhone (context, message, transfer or command reply). Newest wins.
    func apply(_ state: [String: Any], persist: Bool = true) {
        let at = (state["updatedAt"] as? NSNumber)?.doubleValue ?? 0
        guard at >= stateAt else { return }
        stateAt = at
        confirmedAt = Date(timeIntervalSince1970: at)
        children = (state["children"] as? [[String: Any]] ?? []).compactMap { item in
            guard let id = item["id"] as? String, let name = item["name"] as? String else { return nil }
            return WatchBreakChild(id: id, name: name)
        }
        allowed = state["allowed"] as? Bool ?? false
        authorized = state["authorized"] as? Bool ?? false
        selectionCount = (state["selectionCount"] as? NSNumber)?.intValue ?? 0
        manualLock = state["manualLock"] as? Bool ?? false
        if let options = state["addTimeOptions"] as? [NSNumber], !options.isEmpty { addTimeOptions = options.map(\.intValue) }
        if let s = state["session"] as? [String: Any], let id = s["id"] as? String, let childId = s["childId"] as? String,
           let started = (s["startedAt"] as? NSNumber)?.doubleValue, let deadline = (s["deadline"] as? NSNumber)?.doubleValue {
            session = WatchBreakSession(
                id: id, childId: childId, childName: s["childName"] as? String ?? "", status: s["status"] as? String ?? "",
                startedAt: Date(timeIntervalSince1970: started), deadline: Date(timeIntervalSince1970: deadline),
                version: (s["version"] as? NSNumber)?.intValue ?? 1)
        } else {
            session = nil
        }
        if persist { UserDefaults.standard.set(state, forKey: storageKey) }
        shareWithComplication()
        scheduleReminders()
    }

    /// The running timer for the Screen Time complication (StressComplication.swift).
    private func shareWithComplication() {
        guard let d = UserDefaults(suiteName: "group.com.superdotspals.wellnest.watch") else { return }
        let running = session.flatMap { $0.status == "active" && $0.deadline > Date() ? $0 : nil }
        let old = d.double(forKey: "breakDeadline")
        let new = running?.deadline.timeIntervalSince1970 ?? 0
        guard old != new || d.string(forKey: "breakChild") != running?.childName else { return }
        d.set(running?.childName, forKey: "breakChild")
        d.set(running?.startedAt.timeIntervalSince1970 ?? 0, forKey: "breakStart")
        d.set(new, forKey: "breakDeadline")
        WidgetCenter.shared.reloadTimelines(ofKind: "MoodPalsScreenTime")
    }

    func openFromNotification() {
        openRequest += 1
    }

    /// Asks the iPhone for its current state (used when the screen opens).
    func refresh() async {
        guard pending == nil else { return }
        _ = await send(["action": "state", "commandId": UUID().uuidString], quiet: true)
    }

    @discardableResult
    func command(_ action: String, childId: String? = nil, minutes: Int? = nil, replace: Bool = false) async -> Bool {
        guard pending == nil else { return false }
        var command: [String: Any] = ["action": action, "commandId": UUID().uuidString]
        if let childId { command["childId"] = childId }
        if replace { command["replace"] = true }
        if let minutes { command["minutes"] = minutes }
        // Commands on a session carry the version the parent saw, so a stale tap can't change a newer session.
        if !["start", "lock", "unlock"].contains(action), let session {
            command["sessionId"] = session.id
            // Stop always stops the current session, even if time was added or it ran out since the watch last heard.
            if !["cancel", "release"].contains(action) { command["expectedVersion"] = session.version }
        }
        pending = action
        defer { pending = nil }
        return await send(command, quiet: false)
    }

    private func send(_ command: [String: Any], quiet: Bool) async -> Bool {
        guard WCSession.isSupported() else { return false }
        let wc = WCSession.default
        if wc.activationState != .activated { WatchPhoneLink.shared.activate() }
        // Right after the watch wakes, the link to the iPhone can take a moment to come back.
        for _ in 0..<15 where !(wc.activationState == .activated && wc.isReachable) {
            try? await Task.sleep(for: .milliseconds(200))
        }
        guard wc.activationState == .activated, wc.isReachable else {
            if !quiet { error = "Can't reach your iPhone right now. Open MoodPals on your iPhone, then try again." }
            return false
        }
        if !quiet { error = nil }
        do {
            let reply: [String: Any] = try await withCheckedThrowingContinuation { continuation in
                wc.sendMessage(["screenBreakCommand": command], replyHandler: { continuation.resume(returning: $0) },
                               errorHandler: { continuation.resume(throwing: $0) })
            }
            guard let result = reply["screenBreakReply"] as? [String: Any] else {
                if !quiet { error = "Update MoodPals on your iPhone to use Screen Break." }
                return false
            }
            if let state = result["state"] as? [String: Any] { apply(state) }
            if result["ok"] as? Bool == true { return true }
            if !quiet { error = result["error"] as? String ?? "Your iPhone couldn't do that." }
            return false
        } catch {
            if !quiet { self.error = "Your iPhone didn't confirm. Check that it's nearby, then try again." }
            return false
        }
    }

    /// The watch keeps its own reminder so the parent hears it even while the child is using the iPhone
    /// (an unlocked iPhone keeps its notifications to itself). Same identifiers as the iPhone's.
    private func scheduleReminders() {
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: [warnId, endId])
        guard let session, session.status == "active" else { return }
        let warnAt = session.deadline.addingTimeInterval(-300)
        if session.deadline.timeIntervalSince(session.startedAt) > 300 && warnAt.timeIntervalSinceNow > 5 {
            add(warnId, title: "\(session.childName)'s screen time ends in 5 minutes.", body: "Tap to add time or stop.", at: warnAt)
        }
        if session.deadline.timeIntervalSinceNow > 1 {
            add(endId, title: "\(session.childName)'s screen time is over", body: "Apps are locked. Tap to unlock your iPhone.", at: session.deadline,
                category: ScreenBreakNotifications.endedCategory)
        }
    }

    /// Notification "Unlock": opens the Lock page and unlocks the iPhone (the lock turns green once it confirms).
    func unlockFromNotification() {
        openFromNotification()
        Task { @MainActor in
            for _ in 0..<3 {
                if self.manualLock || self.session?.isLocked == true {
                    if await self.command("unlock") { return }
                } else {
                    await self.refresh()
                    if !(self.manualLock || self.session?.isLocked == true) { return }
                }
                try? await Task.sleep(for: .seconds(1))
            }
        }
    }

    private func add(_ id: String, title: String, body: String, at date: Date, category: String? = nil) {
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        content.sound = .default
        if let category { content.categoryIdentifier = category }
        content.userInfo = ["action": "screenBreak"]
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: max(1, date.timeIntervalSinceNow), repeats: false)
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: id, content: content, trigger: trigger))
    }
}

/// Screen Break home (watch home screen lock icon). A running timer shows its countdown; otherwise the
/// Lock page, with the timer's member list one swipe to the right.
struct WatchBreakHomeView: View {
    @ObservedObject private var store = WatchScreenBreakStore.shared
    @Binding var path: [WatchBreakChild]
    @State private var managing = false
    @ObservedObject private var devices = WatchFamilyDevicesStore.shared
    /// 0: Lock page, 1: member list. While this iPhone's timer runs: 0 timer, 1 Lock page, 2 member list.
    @State private var page = 0
    @State private var tick = 0
    @State private var reveal = 1.0
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var running: WatchBreakSession? {
        guard let session = store.session, session.isRunning else { return nil }
        return session
    }

    var body: some View {
        let _ = tick
        Group {
            if let session = running {
                let active = ActiveBreakView(session: session) { managing = true }
                    .navigationDestination(isPresented: $managing) {
                        ManageBreakView(child: WatchBreakChild(id: session.childId, name: session.childName),
                                        close: { managing = false }, ended: { managing = false; store.navReset += 1 })
                    }
                if devices.devices.isEmpty {
                    active.transition(.opacity)
                } else {
                    // Family devices stay reachable while this iPhone's timer runs.
                    TabView(selection: $page) {
                        active.tag(0)
                        LockPage().tag(1)
                        WatchFamilyView().tag(2)
                    }
                    .tabViewStyle(.page)
                    .transition(.opacity)
                }
            } else {
                TabView(selection: $page) {
                    LockPage().tag(0)
                    WatchFamilyView().tag(1)
                }
                .tabViewStyle(.page)
                .transition(.opacity)
            }
        }
        // Starting fades the dial out and the running countdown in; stopping fades back to the Lock page.
        .animation(reduceMotion ? nil : .easeInOut(duration: 0.45), value: running == nil)
        .opacity(reveal)
        .containerBackground(Color.black, for: .navigation)
        .onChange(of: store.navReset) { _, _ in
            var instant = Transaction()
            instant.disablesAnimations = true
            withTransaction(instant) { path = []; managing = false; reveal = reduceMotion ? 1 : 0 }
            // Fade the new screen in after the instant pop, so Start and Stop read as a change of screen.
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) {
                withAnimation(.easeInOut(duration: 0.4)) { reveal = 1 }
            }
        }
        .navigationDestination(for: WatchBreakChild.self) { ScreenBreakControlView(child: $0) }
        // When a timer ends or stops, any member screen closes and the Lock page shows the lock to tap.
        .onChange(of: running == nil) { _, gone in
            page = 0
            if gone { managing = false; path = []; devices.picked = WatchFamilyDevicesStore.phone }
        }
        // The "time is up" notification opens here, on the Lock page.
        .onChange(of: store.openRequest) { _, _ in page = 0; devices.picked = WatchFamilyDevicesStore.phone }
        .task { await store.refresh() }
        .task { await WatchFamilyDevicesStore.shared.load() }
        // At the deadline the countdown gives way to the lock, even before the iPhone confirms.
        .task(id: running?.deadline) {
            guard let deadline = running?.deadline else { return }
            try? await Task.sleep(for: .seconds(max(0, deadline.timeIntervalSinceNow) + 0.5))
            guard !Task.isCancelled else { return }
            tick += 1
            await store.refresh()
        }
    }
}

/// Lock / Unlock pauses or opens the chosen iPhone apps right away. Nothing is logged.
private struct LockPage: View {
    @ObservedObject private var store = WatchScreenBreakStore.shared

    @ObservedObject private var devices = WatchFamilyDevicesStore.shared

    private var locked: Bool { store.manualLock || store.session?.isLocked == true }

    var body: some View {
        Group {
            if let device = devices.selected {
                SatelliteLockView(device: device)
            } else if let session = store.session, session.isRunning {
                Text("Timer running for \(session.childName) on this iPhone.").font(.footnote).multilineTextAlignment(.center)
            } else if !store.authorized || store.selectionCount == 0 {
                ScrollView {
                    Text("Finish Screen Break setup in MoodPals on your iPhone.")
                        .font(.footnote).multilineTextAlignment(.center)
                }
            } else {
                VStack(spacing: 6) {
                    // Tapping the lock itself locks or unlocks; it animates closed (red) or open (green).
                    Button { run(locked ? "unlock" : "lock") } label: {
                        BreakLockBubble(locked: locked, waiting: store.pending != nil)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(L(store.pending != nil ? "Waiting for iPhone" : locked ? "Apps locked. Unlock" : "Apps unlocked. Lock"))
                }
                .disabled(store.pending != nil)
            }
        }
        .navigationTitle(devices.selected?.name ?? "Lock")
        // With no family devices there is no device icon: the lock is this iPhone's.
        .breakDevicePicker()
    }

    /// A failed lock or unlock gets a failure tap.
    private func run(_ action: String) {
        Task { @MainActor in
            if await store.command(action) == false { WKInterfaceDevice.current().play(.failure) }
        }
    }
}

/// Timer → choose the member the time is for.
struct WatchFamilyView: View {
    @ObservedObject private var store = WatchScreenBreakStore.shared
    @ObservedObject private var devices = WatchFamilyDevicesStore.shared
    @ObservedObject private var replies = WatchMoodReplies.shared

    /// Latest mood this family member shared with the Circle, if any.
    private func mood(of child: WatchBreakChild) -> String? {
        replies.moods.filter { $0.name == child.name }.max { $0.sharedAt < $1.sharedAt }?.mood
    }
    private func running(_ child: WatchBreakChild) -> Bool {
        devices.device(usedBy: child.id) != nil || (store.session?.isRunning == true && store.session?.childId == child.id)
    }

    var body: some View {
        List {
            if store.children.isEmpty {
                Text("Add family members in MoodPals on your iPhone, in the Family tab.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
            ForEach(store.children) { child in
                NavigationLink(value: child) {
                    HStack(spacing: 8) {
                    Group {
                        if let m = mood(of: child) {
                            AnimatedMoodMascot(mood: m, size: 30, isActive: false)
                        } else {
                            Text(String(child.name.prefix(1))).font(.system(size: 15, weight: .bold, design: .rounded))
                                .foregroundStyle(.white)
                                .frame(width: 30, height: 30).background(Circle().fill(BreakStyle.accent.opacity(0.45)))
                        }
                    }
                    .frame(width: 30, height: 30)
                    .padding(2)
                    .overlay(Circle().stroke(running(child) ? BreakStyle.accent : .clear, lineWidth: 2.5))
                    VStack(alignment: .leading, spacing: 2) {
                        Text(child.name).font(.headline)
                        if let device = devices.device(usedBy: child.id) {
                            Text("Timer running on \(device.name)").font(.caption2).foregroundStyle(BreakStyle.accent)
                        } else if let session = store.session, session.isRunning {
                            Text(session.childId == child.id ? L("Timer running") : String(format: L("Timer running for %@"), session.childName))
                                .font(.caption2).foregroundStyle(BreakStyle.accent)
                        } else {
                            Text("Ready").font(.caption2).foregroundStyle(.secondary)
                        }
                    }
                    }
                }
            }
        }
        .tint(BreakStyle.accent)
        .navigationTitle("Timer")
        .task { await replies.refresh() }
    }
}

// MARK: - Style (MoodPals green for main actions, soft fills, muted red for destructive)

enum BreakStyle {
    /// Main actions, dials and rings follow the watch theme.
    static var accent: Color { WatchTheme.loadSaved().accent }
    static let amber = Color(red: 0.95, green: 0.65, blue: 0.44)
    static let red = Color(red: 0.84, green: 0.36, blue: 0.47)
    /// Same orange as the iPhone's End Now button.
    static let stop = Color(red: 0xF4 / 255, green: 0xA5 / 255, blue: 0x70 / 255)
    static let fill = Color.white.opacity(0.14)
    /// One size for the time dial and the running timer ring.
    static var ring: CGFloat { WKInterfaceDevice.current().screenBounds.width * 0.6 }
}

struct BreakButtonStyle: ButtonStyle {
    enum Kind { case primary, secondary, destructive }
    var kind: Kind
    /// A smaller capsule sized to its label, for secondary steps.
    var compact = false

    func makeBody(configuration: Configuration) -> some View {
        StyledLabel(configuration: configuration, kind: kind, compact: compact)
    }

    private struct StyledLabel: View {
        let configuration: ButtonStyleConfiguration
        let kind: Kind
        let compact: Bool
        @Environment(\.isEnabled) private var isEnabled

        var body: some View {
            configuration.label
                .font(.system(.body, design: .rounded).weight(.bold))
                .foregroundStyle(.white)
                .lineLimit(1)
                .minimumScaleFactor(0.75)
                .padding(.horizontal, compact ? 18 : 0)
                .frame(maxWidth: compact ? nil : .infinity, minHeight: compact ? 36 : 44)
                .background(Capsule().fill(fill))
                .background(DuoColor.edge(Capsule(), fill).offset(y: configuration.isPressed ? 0 : 3))
                .offset(y: configuration.isPressed ? 3 : 0)
                .opacity(!isEnabled ? 0.45 : 1)
                .contentShape(Capsule())
        }

        private var fill: Color {
            switch kind {
            case .primary: return BreakStyle.accent
            case .secondary: return BreakStyle.fill
            case .destructive: return BreakStyle.red.opacity(0.85)
            }
        }
    }
}

// MARK: - Circular duration dial (Digital Crown or drag)

struct DurationDial: View {
    @Binding var minutes: Int
    let range: ClosedRange<Int>
    var step = 5
    var prefix = ""
    @State private var crown: Double = 0
    @FocusState private var focused: Bool

    private var fraction: Double {
        Double(minutes - range.lowerBound) / Double(max(1, range.upperBound - range.lowerBound))
    }
    private var hoursText: String {
        let h = minutes / 60, m = minutes % 60
        return h == 0 ? "min" : (m == 0 ? "\(h) hr" : "\(h) hr \(m) min")
    }

    var body: some View {
        GeometryReader { geo in
            let size = min(geo.size.width, geo.size.height)
            let line = max(6, size * 0.075)
            ZStack {
                Circle().stroke(BreakStyle.fill, lineWidth: line)
                Circle()
                    .trim(from: 0, to: max(0.001, fraction))
                    .stroke(BreakStyle.accent, style: StrokeStyle(lineWidth: line, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                Circle()
                    .fill(Color.white)
                    .frame(width: line * 1.5, height: line * 1.5)
                    .offset(y: -size / 2)
                    .rotationEffect(.degrees(360 * fraction))
                VStack(spacing: 0) {
                    Text("\(prefix)\(minutes)")
                        .font(.system(size: size * 0.3, weight: .bold))
                        .monospacedDigit()
                        .lineLimit(1)
                        .minimumScaleFactor(0.5)
                    Text(minutes >= 60 ? hoursText : L("min"))
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                }
                .padding(.horizontal, line * 2)
            }
            .frame(width: size, height: size)
            .position(x: geo.size.width / 2, y: geo.size.height / 2)
            .contentShape(Circle())
            .gesture(DragGesture(minimumDistance: 4).onChanged { value in
                let dx = value.location.x - geo.size.width / 2, dy = geo.size.height / 2 - value.location.y
                var f = atan2(dx, dy) / (2 * .pi)
                if f < 0 { f += 1 }
                set(range.lowerBound + Int((f * Double(range.upperBound - range.lowerBound)).rounded()), haptic: true)
            })
        }
        .focusable()
        .focused($focused)
        .digitalCrownRotation($crown, from: Double(range.lowerBound), through: Double(range.upperBound), by: Double(step),
                              sensitivity: .medium, isContinuous: false, isHapticFeedbackEnabled: true)
        .onAppear { crown = Double(minutes); focused = true }
        .onChange(of: crown) { _, value in set(Int(value.rounded()), haptic: false) }
        .accessibilityElement()
        .accessibilityLabel("Duration")
        .accessibilityValue("\(prefix)\(minutes) minutes")
        .accessibilityAdjustableAction { direction in
            set(minutes + (direction == .increment ? step : -step), haptic: false)
        }
    }

    private func set(_ value: Int, haptic: Bool) {
        let snapped = min(range.upperBound, max(range.lowerBound, Int((Double(value) / Double(step)).rounded()) * step))
        if Int(crown.rounded()) != snapped { crown = Double(snapped) }
        guard snapped != minutes else { return }
        minutes = snapped
        // The crown plays its own detent haptics; drags get a light click.
        if haptic { WKInterfaceDevice.current().play(.click) }
    }
}

/// Member the timer is for, shown just left of the corner Start / Stop button.
/// Small capsule for Start / Stop / OK under the ring; it stays in one place on every timer screen.
struct BreakPillStyle: ButtonStyle {
    let color: Color
    func makeBody(configuration: Configuration) -> some View { Pill(configuration: configuration, color: color) }
    private struct Pill: View {
        let configuration: ButtonStyleConfiguration
        let color: Color
        @Environment(\.isEnabled) private var isEnabled
        var body: some View {
            let pressed = configuration.isPressed
            configuration.label
                .font(.system(size: 13, weight: .bold, design: .rounded))
                .foregroundStyle(.white)
                .lineLimit(1)
                .padding(.horizontal, 16)
                .frame(minWidth: 80, minHeight: 28)
                .background(Capsule().fill(color))
                .background(DuoColor.edge(Capsule(), color).offset(y: pressed ? 0 : 2))
                .offset(y: pressed ? 2 : 0)
                .opacity(isEnabled ? 1 : 0.45)
                .contentShape(Capsule())
                .animation(.easeOut(duration: 0.08), value: pressed)
        }
    }
}

/// Ring on top, pill button at the bottom with a gap, the same on the dial and the running timer.
struct BreakRingLayout<Ring: View, Action: View>: View {
    @ViewBuilder let ring: () -> Ring
    @ViewBuilder let action: () -> Action
    var body: some View {
        VStack(spacing: 12) {
            ring()
            action().transaction { $0.animation = nil }
        }
        .padding(.top, 4)
    }
}

extension View {
    /// First name only, in the small inline title, so long names never crowd the ring.
    func breakTitle(_ name: String) -> some View {
        navigationTitle(name.split(separator: " ").first.map(String.init) ?? name)
            .navigationBarTitleDisplayMode(.inline)
    }
}

struct BreakMemberName: View {
    let name: String

    var body: some View {
        Text(name)
            .font(.footnote.weight(.semibold))
            .foregroundStyle(.white)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
            .accessibilityHidden(true)
    }
}

struct BreakStartButton: View {
    var busy = false
    let label: String
    let action: () -> Void
    var body: some View {
        Button(action: action) {
            HStack(spacing: 4) {
                if busy { ProgressView().tint(.white).frame(width: 12, height: 12) }
                else { Image(systemName: "play.fill").font(.system(size: 10, weight: .bold)) }
                Text("Start")
            }
        }
        .buttonStyle(BreakPillStyle(color: BreakStyle.accent))
        .accessibilityLabel(label)
    }
}

/// Round button for the bottom corner of the dial and running-timer screens (Start / Stop).
struct BreakCornerButton: View {
    let systemImage: String
    let color: Color
    var busy = false
    let label: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            ZStack {
                Circle().fill(color)
                if busy {
                    ProgressView().tint(.white)
                } else {
                    Image(systemName: systemImage).font(.system(size: 18, weight: .bold)).foregroundStyle(.white)
                }
            }
            .frame(width: 44, height: 44)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }
}

// MARK: - Lock

struct BreakLock: View {
    let locked: Bool
    var size: CGFloat = 30
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var breathe = false

    var body: some View {
        Image(systemName: locked ? "lock.fill" : "lock.open.fill")
            .font(.system(size: size, weight: .semibold))
            .foregroundStyle(BreakStyle.accent)
            .contentTransition(.symbolEffect(.replace))
            .scaleEffect(breathe ? 1.06 : 1)
            .animation(reduceMotion ? nil : .easeInOut(duration: 0.35), value: locked)
            .onAppear { startBreathing() }
            .onChange(of: locked) { _, _ in startBreathing() }
            .accessibilityHidden(true)
    }

    private func startBreathing() {
        guard !reduceMotion, locked else { breathe = false; return }
        withAnimation(.easeInOut(duration: 1.8).repeatForever(autoreverses: true)) { breathe = true }
    }
}

/// Big theme-coloured lock button: solid when locked, soft when open. While the iPhone confirms,
/// a ring sweeps around it; when the state flips the lock bounces with a click tap.
struct BreakLockBubble: View {
    let locked: Bool
    let waiting: Bool
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let c = BreakStyle.accent
        VStack(spacing: 8) {
            ZStack {
                if waiting {
                    TimelineView(.animation(paused: reduceMotion)) { context in
                        let turn = context.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 1.2) / 1.2
                        Circle().trim(from: 0, to: 0.3)
                            .stroke(c, style: StrokeStyle(lineWidth: 5, lineCap: .round))
                            .rotationEffect(.degrees(turn * 360 - 90))
                    }
                    .frame(width: 128, height: 128)
                }
                Circle()
                    .fill(locked ? c : c.opacity(0.18))
                    .overlay(Circle().stroke(c, lineWidth: locked ? 0 : 3))
                    .background(DuoColor.edge(Circle(), c).offset(y: locked ? 4 : 0).opacity(locked ? 1 : 0))
                    .frame(width: 108, height: 108)
                Image(systemName: locked ? "lock.fill" : "lock.open.fill")
                    .font(.system(size: 46, weight: .bold))
                    .foregroundStyle(locked ? Color.white : c)
                    .contentTransition(.symbolEffect(.replace))
                    .symbolEffect(.bounce, value: locked)
            }
            .frame(width: 132, height: 132)
            Text(L(waiting ? (locked ? "Unlocking…" : "Locking…") : (locked ? "Locked" : "Open")))
                .font(.system(size: 12, weight: .heavy, design: .rounded))
                .foregroundStyle(locked ? Color.white : Color.white.opacity(0.85))
                .padding(.horizontal, 12).padding(.vertical, 4)
                .background(Capsule().fill(locked ? c.opacity(0.35) : Color.white.opacity(0.12)))
        }
        .animation(reduceMotion ? nil : .spring(response: 0.35, dampingFraction: 0.6), value: locked)
        .onChange(of: locked) { _, _ in WKInterfaceDevice.current().play(.click) }
    }
}

// MARK: - Countdown ring

private struct BreakRing<Content: View>: View {
    let fraction: Double
    let tint: Color
    @ViewBuilder let content: () -> Content

    var body: some View {
        GeometryReader { geo in
            let size = min(geo.size.width, geo.size.height)
            let line = max(6, size * 0.075)
            ZStack {
                Circle().stroke(BreakStyle.fill, lineWidth: line)
                Circle()
                    .trim(from: 0, to: max(0.001, min(1, fraction)))
                    .stroke(tint, style: StrokeStyle(lineWidth: line, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                content().padding(.horizontal, line * 2)
            }
            .frame(width: size, height: size)
            .position(x: geo.size.width / 2, y: geo.size.height / 2)
        }
    }
}

// MARK: - Member screen

struct ScreenBreakControlView: View {
    let child: WatchBreakChild
    @ObservedObject private var store = WatchScreenBreakStore.shared
    @AppStorage("screenBreak.lastMinutes") private var lastMinutes = 30
    @State private var minutes = 30
    @State private var managing = false
    @State private var justEnded = false
    @State private var leaving = false
    /// With family devices linked, the device list comes right after the child: child → device → Start.
    @State private var chosen = false
    @State private var replacing = false
    @Environment(\.dismiss) private var dismiss

    private var mine: WatchBreakSession? {
        guard let session = store.session, session.childId == child.id, session.isRunning else { return nil }
        return session
    }
    private var other: WatchBreakSession? {
        guard let session = store.session, session.childId != child.id, session.isRunning else { return nil }
        return session
    }

    @ObservedObject private var devices = WatchFamilyDevicesStore.shared

    var body: some View {
        Group {
            if justEnded {
                BreakEndedView()
            } else if let session = mine {
                ActiveBreakView(session: session) { managing = true }
            } else if let device = devices.device(usedBy: child.id) {
                RemoteBreakView(child: child, device: device)
            } else if !chosen && !devices.devices.isEmpty {
                DeviceChoiceList { chosen = true }
            } else if let device = devices.selected {
                RemoteBreakView(child: child, device: device)
            } else if !store.authorized || store.selectionCount == 0 {
                note("Finish Screen Break setup in MoodPals on your iPhone.")
            } else if !store.allowed {
                note("Your free trial has ended. Get MoodPals Plus on your iPhone to start a Screen Break.")
            } else {
                BreakRingLayout {
                    DurationDial(minutes: $minutes, range: 5...180)
                    if store.error != nil { StatusLine() }
                } action: {
                    BreakStartButton(busy: store.pending == "start", label: String(format: L("Start for %@"), child.name)) {
                        if other != nil { replacing = true } else { start() }
                    }
                }
                .disabled(store.pending != nil)
                .breakTitle(child.name)
            }
        }
        .opacity(leaving ? 0 : 1)
        .containerBackground(Color.black, for: .navigation)
        .navigationDestination(isPresented: $managing) {
            ManageBreakView(child: child, close: { managing = false }, ended: finishEnd)
        }
        .confirmationDialog("\(other?.childName ?? "Someone")'s timer is running", isPresented: $replacing, titleVisibility: .visible) {
            Button("Start") { start(replace: true) }
            Button("Cancel", role: .cancel) {}
        } message: { Text("Starting ends it.") }
        .onAppear { minutes = min(180, max(5, (lastMinutes / 5) * 5)) }
        .onChange(of: mine == nil) { _, gone in if gone { managing = false } }
        // A member's running timer stays on its device, so there is nothing to switch.
        .breakDevicePicker(shown: chosen && mine == nil && devices.device(usedBy: child.id) == nil)
        .task { await store.refresh() }
        .task { await devices.load() }
    }

    private func note(_ text: String) -> some View {
        ScrollView {
            VStack(spacing: 8) {
                Text(text).font(.footnote).multilineTextAlignment(.center)
                StatusLine()
            }
        }
    }

    private func start(replace: Bool = false) {
        let chosen = minutes
        Task { @MainActor in
            if await store.command("start", childId: child.id, minutes: chosen, replace: replace) {
                lastMinutes = chosen
                withAnimation(.easeOut(duration: 0.25)) { leaving = true }
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { store.navReset += 1 }
            }
        }
    }

    private func finishEnd() {
        managing = false
        store.navReset += 1
    }
}

/// Waiting and error text shared by the Screen Break screens.
private struct StatusLine: View {
    @ObservedObject private var store = WatchScreenBreakStore.shared

    var body: some View {
        if store.pending != nil {
            HStack(spacing: 6) {
                ProgressView().frame(width: 16, height: 16)
                Text("Waiting for iPhone…").font(.caption2).foregroundStyle(.secondary)
            }
        } else if let error = store.error {
            Text(error).font(.caption2).foregroundStyle(BreakStyle.red).multilineTextAlignment(.center)
        }
    }
}

/// Countdown from the iPhone's deadline: correct after the app is closed and reopened, with no running timer.
/// With the wrist down (always-on) it shows whole minutes only.
private struct ActiveBreakView: View {
    let session: WatchBreakSession
    let onManage: () -> Void
    @ObservedObject private var store = WatchScreenBreakStore.shared
    @Environment(\.isLuminanceReduced) private var dimmed
    /// Digital Crown turn: minutes to add (positive) or remove (negative), applied shortly after turning stops.
    @State private var crown: Double = 0
    @State private var dragMinutes = 0
    /// Deadline the crown preview is based on. Once the iPhone confirms a new deadline the preview no longer applies,
    /// so the change is never counted twice.
    @State private var dragBase: Date?
    @State private var commit: Task<Void, Never>?
    @FocusState private var focused: Bool

    private var preview: Int { dragBase == session.deadline ? dragMinutes : 0 }
    private var canAdjust: Bool { session.status == "active" && !dimmed }
    /// At least 1 minute has to stay on the timer.
    private var lowest: Int { -max(0, (Int(session.deadline.timeIntervalSinceNow / 60) - 1) / 5 * 5) }

    var body: some View {
        TimelineView(.periodic(from: .now, by: dimmed ? 60 : 1)) { context in
            let rawLeft = max(0, session.deadline.timeIntervalSince(context.date))
            let left = max(0, rawLeft + Double(preview * 60))
            let total = max(1, session.deadline.timeIntervalSince(session.startedAt) + Double(preview * 60))
            let timeUp = session.status == "restricted" || rawLeft <= 0
            let passed = timeUp ? 1 : min(1, max(0, 1 - left / total))
            let tint = timeUp ? BreakStyle.amber : BreakStyle.accent
            BreakRingLayout {
            GeometryReader { geo in
                let size = min(geo.size.width, geo.size.height)
                let line = max(7, size * 0.085)
                // The stroke is centred on the circle's edge, so the knob sits on that same path.
                let radius = size / 2
                let angle = Angle.degrees(passed * 360 - 90)
                ZStack {
                    Circle().stroke(BreakStyle.fill, lineWidth: line)
                    // Time left is a bright arc that shrinks clockwise; the white knob marks now.
                    Circle().trim(from: timeUp ? 0 : passed, to: 1)
                        .stroke(timeUp ? AnyShapeStyle(tint) : AnyShapeStyle(AngularGradient(colors: [tint.opacity(0.55), tint], center: .center)),
                                style: StrokeStyle(lineWidth: line, lineCap: .round))
                        .rotationEffect(.degrees(-90))
                    if !timeUp {
                        Circle().fill(.white)
                            .frame(width: line * 0.9, height: line * 0.9)
                            .shadow(color: tint, radius: 3)
                            .offset(x: radius * cos(angle.radians), y: radius * sin(angle.radians))
                    }
                    VStack(spacing: 0) {
                        Text(timeUp ? "0:00" : Self.text(left, seconds: !dimmed))
                            .font(.system(size: size * 0.24, weight: .bold))
                            .monospacedDigit()
                            .lineLimit(1)
                            .minimumScaleFactor(0.5)
                        Text(preview != 0 ? (preview > 0 ? "+\(preview) " : "−\(-preview) ") + L("min") : L(timeUp ? "Apps paused" : "left"))
                            .font(.footnote)
                            .foregroundStyle(preview != 0 ? BreakStyle.accent : timeUp ? BreakStyle.amber : .secondary)
                            .lineLimit(1)
                            .minimumScaleFactor(0.7)
                    }
                    .padding(.horizontal, line * 2)
                }
                .frame(width: size, height: size)
                .position(x: geo.size.width / 2, y: geo.size.height / 2)
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(timeUp ? L("Time is up. Apps are paused on your iPhone.") : String(format: L("%@ left"), Self.spoken(left)))
            .accessibilityHint(canAdjust ? "Turn the Digital Crown to add or remove time." : "")
            .accessibilityAdjustableAction { direction in
                Task { @MainActor in _ = await store.command("adjust", childId: session.childId, minutes: direction == .increment ? 5 : -5) }
            }
            } action: {
                // Stays put: no toolbar, so it never slides in again when the wrist comes back up.
                if timeUp {
                    // OK only closes the timer; the apps stay locked until someone unlocks them on the Lock page.
                    Button { store.navReset += 1 } label: { Text("OK") }
                        .buttonStyle(BreakPillStyle(color: BreakStyle.accent))
                        .disabled(dimmed)
                        .accessibilityLabel("OK. Apps stay locked.")
                } else {
                    Button { stop() } label: {
                        HStack(spacing: 4) {
                            if store.pending == "cancel" { ProgressView().tint(.white).frame(width: 12, height: 12) }
                            else { Image(systemName: "stop.fill").font(.system(size: 10, weight: .bold)) }
                            Text("Stop")
                        }
                    }
                    .buttonStyle(BreakPillStyle(color: BreakStyle.stop))
                    .disabled(dimmed || store.pending != nil)
                    .accessibilityLabel("Stop timer for \(session.childName)")
                }
            }
        }
        .focusable(canAdjust)
        .focused($focused)
        .digitalCrownRotation($crown, from: Double(min(0, lowest)), through: 120, by: 5,
                              sensitivity: .medium, isContinuous: false, isHapticFeedbackEnabled: true)
        .onAppear { focused = true }
        .onChange(of: crown) { _, value in turned(value) }
        // The name sits in the top bar, where watchOS shortens long names, so the ring only holds the time.
        .breakTitle(session.childName)
    }

    /// Turning the crown up adds time and down removes it, in 5-minute steps; it is sent to the iPhone after a short pause.
    private func turned(_ value: Double) {
        let minutes = min(120, max(lowest, Int((value / 5).rounded()) * 5))
        guard canAdjust, store.pending == nil, minutes != 0 || dragBase != nil else { return }
        dragBase = session.deadline
        dragMinutes = minutes
        commit?.cancel()
        commit = Task { @MainActor in
            try? await Task.sleep(for: .seconds(1.2))
            guard !Task.isCancelled else { return }
            let change = dragMinutes
            if change != 0 { _ = await store.command("adjust", childId: session.childId, minutes: change) }
            dragMinutes = 0
            dragBase = nil
            crown = 0
        }
    }

    /// Stops right away (no confirmation); the Screen Break home then fades back to the Lock screen.
    private func stop() {
        guard store.pending == nil else { return }
        Task { @MainActor in
            if await store.command("cancel", childId: session.childId) { store.navReset += 1 }
        }
    }

    static func text(_ seconds: TimeInterval, seconds showSeconds: Bool) -> String {
        let s = Int(seconds.rounded(.up)), h = s / 3600, m = s % 3600 / 60, r = s % 60
        if !showSeconds {
            let minutes = Int((seconds / 60).rounded(.up))
            return minutes >= 60 ? "\(minutes / 60)h \(minutes % 60)m" : "\(minutes) min"
        }
        return h > 0 ? String(format: "%d:%02d:%02d", h, m, r) : String(format: "%d:%02d", m, r)
    }

    static func spoken(_ seconds: TimeInterval) -> String {
        let minutes = Int((seconds / 60).rounded(.up))
        return minutes >= 60 ? "\(minutes / 60) hours \(minutes % 60) minutes" : "\(minutes) minutes"
    }
}

private struct BreakEndedView: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var hop = false
    var body: some View {
        VStack(spacing: 6) {
            AnimatedMoodMascot(mood: "Happy", size: 60)
                .frame(width: 60, height: 60)
                .scaleEffect(hop ? 1.12 : 1)
                .offset(y: hop ? -6 : 0)
                .onAppear {
                    guard !reduceMotion else { return }
                    withAnimation(.spring(response: 0.3, dampingFraction: 0.4).repeatCount(2, autoreverses: true)) { hop = true }
                }
            Text("Break done!").font(.headline)
            Text("Apps are open again.").font(.caption2).foregroundStyle(.secondary)
        }
        .accessibilityElement(children: .combine)
    }
}

private struct ManageBreakView: View {
    let child: WatchBreakChild
    let close: () -> Void
    let ended: () -> Void
    @ObservedObject private var store = WatchScreenBreakStore.shared
    @State private var adding = false
    @State private var confirming = false
    @State private var stopping = false

    private var session: WatchBreakSession? {
        guard let session = store.session, session.childId == child.id, session.isRunning else { return nil }
        return session
    }

    var body: some View {
        VStack(spacing: 8) {
            // After Stop is confirmed the options never come back; the home fades to the Lock screen.
            if stopping || session == nil {
                ProgressView()
                Text("Stopping…").font(.caption2).foregroundStyle(.secondary)
            } else {
                Button("Add Time") { adding = true }.buttonStyle(BreakButtonStyle(kind: .primary))
                Button("Stop") { confirming = true }.buttonStyle(BreakButtonStyle(kind: .destructive))
            }
            StatusLine()
        }
        .disabled(store.pending != nil)
        .navigationTitle("Manage")
        .containerBackground(Color.black, for: .navigation)
        .navigationDestination(isPresented: $adding) { AddTimeView(child: child, done: close) }
        .confirmationDialog("Stop \(child.name)'s timer?", isPresented: $confirming, titleVisibility: .visible) {
            Button("Stop", role: .destructive) { stopping = true; end() }
            Button("Keep Going", role: .cancel) {}
        } message: {
            Text("The timer ends and the iPhone apps stay open.")
        }
    }

    /// Stop: ends the timer, keeps only the time used and leaves the apps open.
    private func end() {
        Task { @MainActor in
            for _ in 0..<2 {
                guard let current = session else { ended(); return }
                if await store.command("cancel", childId: child.id) { ended(); return }
                // The iPhone may have just reached the deadline; retry once against the state it returned.
                guard let latest = session, latest.version != current.version || latest.status != current.status else { stopping = false; return }
                store.error = nil
            }
            stopping = false
        }
    }
}

private struct AddTimeView: View {
    let child: WatchBreakChild
    let done: () -> Void
    @ObservedObject private var store = WatchScreenBreakStore.shared
    @State private var minutes = 15

    var body: some View {
        VStack(spacing: 20) {
            DurationDial(minutes: $minutes, range: 5...120, prefix: "+")
                .frame(width: BreakStyle.ring, height: BreakStyle.ring)
            Button(L(store.pending == "addTime" ? "Adding…" : "Add Time")) { add() }
                .buttonStyle(BreakButtonStyle(kind: .primary))
            StatusLine()
        }
        .disabled(store.pending != nil)
        .navigationTitle("Add Time")
        .containerBackground(Color.black, for: .navigation)
    }

    private func add() {
        let extra = minutes
        Task { @MainActor in if await store.command("addTime", childId: child.id, minutes: extra) { done() } }
    }
}
