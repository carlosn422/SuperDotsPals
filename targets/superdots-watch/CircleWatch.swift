import SwiftUI
import WatchKit
import WidgetKit

/// One unread Circle item from `circle_watch_inbox`: a response to my shared mood or a Little Signal sent to me.
struct WatchReaction: Identifiable, Hashable {
    let id: String
    let kind: String
    /// Push `ref` for this item: shared mood id for responses, signal id for Little Signals.
    let refId: String
    /// Shared mood for responses; nil for Little Signals.
    let mood: String?
    let name: String
    let emoji: String
    let label: String?
    let at: Date

    var isSignal: Bool { kind == "signal" }
    /// Pending-read key; signals are prefixed so they're marked read with their own RPC.
    var readKey: String { isSignal ? "s:" + id : id }
    var subtitle: String { label ?? mood.map(MoodLabel.display) ?? (isSignal ? "Little Signal" : "Response") }
}

/// "+N more" bubble shown instead of animating every reaction in a large batch.
struct WatchReactionSummary: Equatable {
    let id = UUID()
    let emojis: [String]
    let count: Int
}

/// Unread Circle reactions on the watch. Polls only while the app is active; a reaction is marked read
/// when it is opened from the Circle list.
@MainActor
final class WatchCircleStore: ObservableObject {
    static let shared = WatchCircleStore()
    @Published private(set) var unread: [WatchReaction] = [] {
        didSet {
            guard unread.count != oldValue.count else { return }
            UserDefaults(suiteName: "group.com.superdotspals.wellnest.watch")?.set(unread.count, forKey: "circleUnread")
            WidgetCenter.shared.reloadTimelines(ofKind: "MoodPalsCircle")
        }
    }
    /// Reaction currently floating over the home screen.
    @Published private(set) var floating: WatchReaction?
    /// Summary for the rest of a batch after `maxIndividualFloats`; those reactions stay unread.
    @Published private(set) var summary: WatchReactionSummary?
    /// Navigation inside the Circle sheet; set when a notification tap opens a specific item.
    @Published var path: [WatchReaction] = []
    /// Bumped when a notification tap asks the home screen to show Circle.
    @Published private(set) var openRequest = 0
    private var pendingOpenRef: String? {
        didSet { if pendingOpenRef == nil { openingFromNotification = false } }
    }
    /// True while a notification tap waits for its item, so the list shows a spinner instead of "All caught up".
    @Published private(set) var openingFromNotification = false
    /// Friend's mood a notification or pop-in asked Circle to open.
    @Published var openMoodRef: String?
    /// Friend's mood that arrived while the app is open.
    @Published var popIn: WatchFriendMood?

    /// True while the mood picker or a sheet covers the home screen; animations wait until it clears.
    var hold = false {
        didSet {
            guard hold != oldValue else { return }
            if hold { interruptFloating(requeue: true) } else { playNext() }
        }
    }

    static let fadeInDuration: TimeInterval = 0.25
    static let visibleDuration: TimeInterval = 2.6
    /// Time from appearing until the fade-out starts.
    static let floatDuration: TimeInterval = fadeInDuration + visibleDuration
    static let fadeDuration: TimeInterval = 0.35
    static let maxIndividualFloats = 3
    static let summaryVisibleDuration: TimeInterval = 4.0

    private struct PendingShare: Codable { let event: String; let mood: String; let at: Date }

    private let defaults = UserDefaults.standard
    private let knownKey = "circle.knownReactionIds"
    private let readsKey = "circle.pendingReactionReads"
    private let sharesKey = "circle.pendingMoodShares"
    private var sync: WatchThemeSync { .shared }

    private var active = false
    private var baselined = false
    private var queue: [WatchReaction] = []
    /// Individual floats played back to back in the current batch.
    private var batchPlayed = 0
    private var pollTask: Task<Void, Never>?
    private var floatTask: Task<Void, Never>?
    private var markedRead: Set<String> = []
    private var flushingReads = false
    private var flushingShares = false

    // Ids already seen (baseline, animated or opened) so the same notification never floats twice.
    private var known: [String] {
        get { defaults.stringArray(forKey: knownKey) ?? [] }
        set { defaults.set(Array(newValue.suffix(400)), forKey: knownKey) }
    }
    // Read acknowledgements not yet confirmed by the server.
    private var pendingReads: [String] {
        get { defaults.stringArray(forKey: readsKey) ?? [] }
        set { defaults.set(Array(newValue.suffix(200)), forKey: readsKey) }
    }
    private var pendingShares: [PendingShare] {
        get { (defaults.data(forKey: sharesKey)).flatMap { try? JSONDecoder().decode([PendingShare].self, from: $0) } ?? [] }
        set { defaults.set(try? JSONEncoder().encode(newValue), forKey: sharesKey) }
    }

    /// Called with `scenePhase == .active` (and a connected account). Leaving active stops polling,
    /// drops the queue and abandons any floating reaction without marking it read.
    func setActive(_ value: Bool) {
        guard value != active else { return }
        NSLog("[WatchCircle] active=%d", value ? 1 : 0)
        active = value
        pollTask?.cancel()
        pollTask = nil
        if value {
            // The first fetch after opening is a baseline: reactions that arrived while closed never float.
            baselined = false
            pollTask = Task {
                while !Task.isCancelled {
                    await self.poll()
                    try? await Task.sleep(for: .seconds(10))
                }
            }
        } else {
            interruptFloating(requeue: false)
            queue.removeAll()
            batchPlayed = 0
        }
    }

    func poll() async {
        guard active, sync.connected else { return }
        await flushReads()
        await flushMoodShares()
        let rows: [WatchReaction]
        do {
            let data = try await sync.rpc("circle_watch_inbox", ["p_unread_only": true, "p_limit": 50])
            rows = Self.parse(data)
        } catch {
            NSLog("[WatchCircle] Inbox failed: %@", error.localizedDescription)
            return
        }
        guard active else { return }
        let acked = Set(pendingReads).union(markedRead)
        let fresh = rows.filter { !acked.contains($0.readKey) }
        unread = fresh
        let ids = Set(fresh.map(\.id))
        // Read elsewhere (e.g. on the iPhone) before it could float: never animate it.
        queue.removeAll { !ids.contains($0.id) }
        var seen = known
        let seenSet = Set(seen)
        let new = fresh.filter { !seenSet.contains($0.id) }
        // New reactions no longer float over the home screen; they wait in the Circle list.
        if !new.isEmpty { seen += new.map(\.id); known = seen }
        if !baselined || !new.isEmpty {
            NSLog("[WatchCircle] Inbox: %ld unread, %ld new%@", fresh.count, new.count, baselined ? "" : " (baseline)")
        }
        baselined = true
        playNext()
        if pendingOpenRef != nil { await resolvePendingOpen() }
    }

    private func playNext() {
        guard active, !hold, floating == nil, summary == nil, floatTask == nil else { return }
        guard !queue.isEmpty else { batchPlayed = 0; return }
        if batchPlayed >= Self.maxIndividualFloats {
            showSummary()
            return
        }
        let next = queue.removeFirst()
        batchPlayed += 1
        floating = next
        floatTask = Task {
            do {
                try await Task.sleep(for: .seconds(Self.floatDuration))
                self.floating = nil
                try await Task.sleep(for: .seconds(Self.fadeDuration + 0.05))
            } catch { return }
            self.floatTask = nil
            // Finished playing while the app stayed active: the reaction has been seen.
            guard self.active else { return }
            self.markRead(next)
            try? await Task.sleep(for: .seconds(0.3))
            self.playNext()
        }
    }

    /// Leaves the rest of the batch unread in Circle (never animated) behind one tappable summary bubble.
    private func showSummary() {
        let rest = queue
        queue.removeAll()
        var emojis: [String] = []
        for reaction in rest where emojis.count < 3 && !emojis.contains(reaction.emoji) { emojis.append(reaction.emoji) }
        summary = WatchReactionSummary(emojis: emojis, count: rest.count)
        floatTask = Task {
            do {
                try await Task.sleep(for: .seconds(Self.fadeInDuration + Self.summaryVisibleDuration))
                self.summary = nil
                try await Task.sleep(for: .seconds(Self.fadeDuration + 0.05))
            } catch { return }
            self.floatTask = nil
            self.batchPlayed = 0
            self.playNext()
        }
    }

    private func interruptFloating(requeue: Bool) {
        floatTask?.cancel()
        floatTask = nil
        if let current = floating, requeue {
            queue.insert(current, at: 0)
            batchPlayed = max(0, batchPlayed - 1)
        }
        floating = nil
        // A summary is not replayed; its reactions are still unread in Circle.
        if summary != nil {
            summary = nil
            batchPlayed = 0
        }
    }

    /// A Circle push while the app is open: a friend's mood pops in instead of a banner. False shows the banner.
    func popInMood(ref: String) async -> Bool {
        guard WKApplication.shared().applicationState == .active, !hold else { return false }
        await WatchMoodReplies.shared.refresh()
        guard let mood = WatchMoodReplies.shared.moods.first(where: { $0.id == ref }) else { return false }
        WKInterfaceDevice.current().play(.notification)
        popIn = mood
        Task { @MainActor in
            try? await Task.sleep(for: .seconds(3.5))
            if self.popIn?.id == mood.id { self.popIn = nil }
        }
        return true
    }

    /// Opens Circle on one friend's mood.
    func openMood(_ id: String) {
        popIn = nil
        path = []
        openMoodRef = id
        openRequest += 1
    }

    /// Answering a friend clears their reactions and Little Signals too.
    func markRead(from name: String) {
        for item in unread where item.name == name { markRead(item) }
    }

    /// Marks one item read; the server call is retried until it succeeds.
    func markRead(_ item: WatchReaction) {
        let key = item.readKey
        guard !markedRead.contains(key) else { return }
        markedRead.insert(key)
        queue.removeAll { $0.id == item.id }
        unread.removeAll { $0.id == item.id }
        if !known.contains(item.id) { known = known + [item.id] }
        if !pendingReads.contains(key) { pendingReads = pendingReads + [key] }
        Task { await flushReads() }
    }

    /// Notification tap: show Circle, then the item the push was about once it's found.
    /// The ref is kept until found, so a cold launch resolves it after the account loads and the first poll runs.
    func openFromNotification(ref: String?) {
        path = []
        openRequest += 1
        pendingOpenRef = (ref?.isEmpty == false) ? ref : nil
        openingFromNotification = pendingOpenRef != nil
        Task {
            for _ in 0..<20 where pendingOpenRef != nil {
                if await resolvePendingOpen() { return }
                try? await Task.sleep(for: .seconds(1))
            }
            // Keep the ref so the first poll after a slow account load still opens it.
            openingFromNotification = false
        }
    }

    @discardableResult
    private func resolvePendingOpen() async -> Bool {
        guard let ref = pendingOpenRef else { return true }
        guard sync.connected else { return false }
        let match: (WatchReaction) -> Bool = { $0.id == ref || $0.refId == ref }
        var item = unread.first(where: match)
        if item == nil, let data = try? await sync.rpc("circle_watch_inbox", ["p_unread_only": false, "p_limit": 50]) {
            item = Self.parse(data).first(where: match)
            // Not a signal or response: it may be a friend's mood. Otherwise stop retrying.
            if item == nil {
                await WatchMoodReplies.shared.refresh()
                if WatchMoodReplies.shared.moods.contains(where: { $0.id == ref }) { openMoodRef = ref }
                pendingOpenRef = nil
                return true
            }
        }
        guard let item, pendingOpenRef == ref else { return false }
        pendingOpenRef = nil
        path = [item]
        return true
    }

    private func flushReads() async {
        let keys = pendingReads
        guard !keys.isEmpty, !flushingReads, sync.connected else { return }
        flushingReads = true
        defer { flushingReads = false }
        let signals = keys.filter { $0.hasPrefix("s:") }.map { String($0.dropFirst(2)) }
        let reactions = keys.filter { !$0.hasPrefix("s:") }
        do {
            if !reactions.isEmpty { _ = try await sync.rpc("circle_mark_reactions_read", ["p_ids": reactions]) }
            if !signals.isEmpty { _ = try await sync.rpc("circle_mark_signals_read", ["p_ids": signals]) }
            pendingReads = pendingReads.filter { !keys.contains($0) }
        } catch {
            NSLog("[WatchCircle] Read sync pending: %@", error.localizedDescription)
        }
    }

    /// A mood picked on the watch. Only the latest unsent change is kept; its event id makes retries idempotent.
    func recordMoodChange(_ mood: String, event: String = UUID().uuidString) {
        pendingShares = [PendingShare(event: event, mood: mood, at: Date())]
    }

    /// Shares queued watch moods with every Circle group that allows them (same recipients as the iPhone).
    func flushMoodShares() async {
        guard !flushingShares, sync.connected else { return }
        let fresh = pendingShares.filter { Date().timeIntervalSince($0.at) < 24 * 3600 }
        guard let share = fresh.first else {
            if !pendingShares.isEmpty { pendingShares = [] }
            return
        }
        flushingShares = true
        defer { flushingShares = false }
        do {
            _ = try await sync.rpc("circle_share_mood_auto", ["p_mood": share.mood, "p_event_id": share.event])
            pendingShares = pendingShares.filter { $0.event != share.event }
            NSLog("[WatchCircle] Shared %@ with Circle", share.mood)
        } catch {
            NSLog("[WatchCircle] Mood share pending: %@", error.localizedDescription)
        }
    }

    func reset() {
        setActive(false)
        unread = []
        path = []
        markedRead = []
        for key in [knownKey, readsKey, sharesKey] { defaults.removeObject(forKey: key) }
    }

    private static func parse(_ data: Data) -> [WatchReaction] {
        let rows = (try? JSONSerialization.jsonObject(with: data)) as? [[String: Any]] ?? []
        return rows.compactMap { row in
            guard let id = row["id"] as? String, let emoji = row["emoji"] as? String else { return nil }
            return WatchReaction(id: id,
                                 kind: row["kind"] as? String ?? "reaction",
                                 refId: row["ref_id"] as? String ?? id,
                                 mood: row["mood"] as? String,
                                 name: row["name"] as? String ?? "A friend",
                                 emoji: emoji,
                                 label: row["label"] as? String,
                                 at: WatchThemeSync.parseTimestamp(row["at"] as? String) ?? Date())
        }
    }
}

/// The emoji alone floats up the screen in a few swaying copies: no bubble and no name.
/// Who sent it and what it means are in Circle. Never takes touches.
struct FloatingReactionView: View {
    let reaction: WatchReaction

    var body: some View {
        FloatingEmojiBurst(emojis: [reaction.emoji], duration: WatchCircleStore.floatDuration + WatchCircleStore.fadeDuration)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("\(reaction.name): \(reaction.subtitle) \(reaction.emoji)")
    }
}

/// The rest of a large batch floats up together the same way; it stays unread in Circle.
struct FloatingSummaryView: View {
    let summary: WatchReactionSummary

    var body: some View {
        FloatingEmojiBurst(emojis: summary.emojis,
                           duration: WatchCircleStore.fadeInDuration + WatchCircleStore.summaryVisibleDuration + WatchCircleStore.fadeDuration)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("\(summary.count) more from your Circle")
    }
}

struct FloatingEmojiBurst: View {
    let emojis: [String]
    let duration: TimeInterval
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var start = Date()
    @State private var particles: [Particle] = []

    private struct Particle {
        let emoji: String
        let x: CGFloat
        let delay: Double
        let size: CGFloat
        let sway: CGFloat
        let phase: Double
    }

    var body: some View {
        GeometryReader { geo in
            if reduceMotion {
                Text(emojis.first ?? "")
                    .font(.system(size: 56))
                    .position(x: geo.size.width / 2, y: geo.size.height / 2)
                    .modifier(FloatIn(duration: duration))
            } else {
                TimelineView(.animation) { context in
                    let t = context.date.timeIntervalSince(start)
                    ZStack {
                        ForEach(particles.indices, id: \.self) { i in
                            let p = particles[i]
                            let local = max(0, t - p.delay)
                            let progress = CGFloat(min(1, local / max(0.5, duration - p.delay)))
                            let travel = geo.size.height + p.size * 2
                            let fade: CGFloat = local <= 0 ? 0 : progress < 0.12 ? progress / 0.12 : progress > 0.7 ? max(0, (1 - progress) / 0.3) : 1
                            Text(p.emoji)
                                .font(.system(size: p.size))
                                .scaleEffect(0.7 + 0.3 * min(1, progress * 4))
                                .position(x: geo.size.width * p.x + CGFloat(sin(local * 2.6 + p.phase)) * p.sway,
                                          y: geo.size.height + p.size - progress * travel)
                                .opacity(Double(fade))
                        }
                    }
                }
            }
        }
        .ignoresSafeArea()
        .allowsHitTesting(false)
        .onAppear {
            start = Date()
            // Three fixed lanes, a new emoji every 0.3 s cycling through them, so copies never overlap:
            // neighbours are a third of the screen apart and the same lane only repeats 0.9 s later.
            let lanes: [CGFloat] = [0.22, 0.5, 0.78]
            var order = lanes.shuffled()
            particles = (0..<6).map { i in
                if i > 0 && i % lanes.count == 0 {
                    let last = order.last
                    repeat { order.shuffle() } while order.first == last
                }
                return Particle(emoji: emojis[i % max(1, emojis.count)],
                                x: order[i % lanes.count],
                                delay: Double(i) * 0.3,
                                size: CGFloat.random(in: 26...34),
                                sway: 4,
                                phase: Double.random(in: 0...(2 * .pi)))
            }
        }
    }
}

/// Fades in while growing from 0.85 and drifts up 10pt; Reduce Motion fades only.
private struct FloatIn: ViewModifier {
    let duration: TimeInterval
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var shown = false
    @State private var risen = false

    func body(content: Content) -> some View {
        content
            .scaleEffect(reduceMotion || shown ? 1 : 0.85)
            .opacity(shown ? 1 : 0)
            .offset(y: reduceMotion ? 0 : (risen ? -10 : 0))
            .onAppear {
                withAnimation(.easeOut(duration: WatchCircleStore.fadeInDuration)) { shown = true }
                guard !reduceMotion else { return }
                withAnimation(.easeOut(duration: duration)) { risen = true }
            }
    }
}

/// Small home-screen button that opens the read-only Circle list.
struct CircleButton: View {
    let unread: Int
    let accent: Color
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            DuoBubble(systemName: "person.2.fill", color: accent, size: 28)
                .overlay(alignment: .topTrailing) {
                    if unread > 0 {
                        Text(unread > 9 ? "9+" : "\(unread)")
                            .font(.system(size: 9, weight: .bold))
                            .foregroundStyle(.white)
                            .padding(.horizontal, 3)
                            .frame(minWidth: 14, minHeight: 14)
                            .background(Capsule().fill(Color.red))
                            .offset(x: 5, y: -4)
                    }
                }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(unread > 0 ? String(format: L("Circle, %d unread"), unread) : L("Circle"))
    }
}

/// Unread responses and Little Signals (opened or floated ones drop out), plus friends' moods to respond to.
/// Family watches only read: they get no Moods section.
struct WatchCirclePerson: Identifiable, Hashable {
    /// Profile id; empty for someone known only from an inbox item.
    let id: String
    let name: String
}

/// Free Little Signals (same ids as LittleSignalsData.ts).
enum WatchSignals {
    static let free: [(id: String, emoji: String, label: String)] = english.map { (id: $0.id, emoji: $0.emoji, label: L($0.label)) }
    private static let english: [(id: String, emoji: String, label: String)] = [
        ("thinking", "❤️", "Thinking of you"), ("hug", "🤗", "Sending a hug"), ("here", "🫶", "Here for you"),
        ("gotthis", "💪", "You've got this"), ("calm", "🌿", "Sending calm"), ("sunshine", "☀️", "Sending sunshine"),
    ]
}

/// One Circle screen: friends' pals across the top, then one day of signals, responses and moods.
/// Family watches only read: they get no moods.
struct WatchCircleList: View {
    @ObservedObject private var circle = WatchCircleStore.shared
    @ObservedObject private var replies = WatchMoodReplies.shared
    @ObservedObject private var sync = WatchThemeSync.shared
    @State private var day = Calendar.current.startOfDay(for: Date())
    @State private var openMood: WatchFriendMood?
    @State private var openPerson: WatchCirclePerson?
    private let accent = WatchTheme.loadSaved().accent

    private enum Item: Identifiable {
        case reaction(WatchReaction), mood(WatchFriendMood)
        var id: String {
            switch self { case .reaction(let r): return "r" + r.id; case .mood(let m): return "m" + m.id }
        }
        var at: Date {
            switch self { case .reaction(let r): return r.at; case .mood(let m): return m.sharedAt }
        }
    }

    private func onDay(_ date: Date) -> Bool { Calendar.current.isDate(date, inSameDayAs: day) }
    private var isToday: Bool { Calendar.current.isDateInToday(day) }
    private var dayLabel: String {
        if isToday { return L("Today") }
        if Calendar.current.isDateInYesterday(day) { return L("Yesterday") }
        return day.formatted(.dateTime.weekday(.abbreviated).day())
    }

    private var items: [Item] {
        let r = circle.unread.filter { onDay($0.at) }.map(Item.reaction)
        // A mood already answered here or on the iPhone leaves the list.
        let m = sync.moodOnly ? [] : replies.moods.filter { $0.myEmoji == nil && onDay($0.sharedAt) }.map(Item.mood)
        return (r + m).sorted { $0.at > $1.at }
    }

    private var people: [WatchCirclePerson] {
        var list = replies.people
        for r in circle.unread where !list.contains(where: { $0.name == r.name }) {
            list.append(WatchCirclePerson(id: "", name: r.name))
        }
        return list.sorted { a, b in
            let na = replies.hasNew(a, unread: circle.unread), nb = replies.hasNew(b, unread: circle.unread)
            if na != nb { return na }
            return (replies.latestMood(a)?.sharedAt ?? .distantPast) > (replies.latestMood(b)?.sharedAt ?? .distantPast)
        }
    }

    var body: some View {
        Group {
            if circle.openingFromNotification {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                List {
                    if !people.isEmpty {
                        Section { faces }
                            .listRowBackground(Color.clear)
                            .listRowInsets(EdgeInsets(top: 0, leading: 0, bottom: 0, trailing: 0))
                    }
                    Section {
                        if items.isEmpty { caughtUp } else { ForEach(items) { row($0) } }
                    } header: { dayPicker }
                }
            }
        }
        .navigationTitle("Circle")
        .navigationDestination(for: WatchReaction.self) { WatchReactionDetail(reaction: $0) }
        .navigationDestination(item: $openMood) { WatchMoodReplyView(mood: $0) }
        .navigationDestination(item: $openPerson) { WatchFriendCard(person: $0) }
        .task {
            while !Task.isCancelled {
                await replies.refresh()
                try? await Task.sleep(for: .seconds(30))
            }
        }
        .onChange(of: circle.openMoodRef, initial: true) { _, ref in
            guard let ref, let mood = replies.moods.first(where: { $0.id == ref }) else { return }
            circle.openMoodRef = nil
            openMood = mood
        }
    }

    private var faces: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                ForEach(people) { person in
                    let new = replies.hasNew(person, unread: circle.unread)
                    Button { openPerson = person } label: {
                        WatchPersonAvatar(person: person, mood: replies.latestMood(person)?.mood, size: 34, accent: accent)
                            .padding(2)
                            .overlay(Circle().stroke(new ? accent : .clear, lineWidth: 2))
                            .overlay(alignment: .topTrailing) {
                                if new { Circle().fill(Color.red).frame(width: 9, height: 9).overlay(Circle().stroke(.black, lineWidth: 1.5)) }
                            }
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(person.name + (new ? L(", new") : ""))
                }
            }
            .padding(.horizontal, 6).padding(.vertical, 2)
        }
    }

    /// Shows one day at a time; arrows step back up to a week.
    private var dayPicker: some View {
        let oldest = Calendar.current.date(byAdding: .day, value: -6, to: Calendar.current.startOfDay(for: Date()))!
        return HStack {
            Button { step(-1) } label: { Image(systemName: "chevron.left") }
                .disabled(day <= oldest).accessibilityLabel("Previous day")
            Spacer(minLength: 0)
            Text(dayLabel).font(.system(size: 14, weight: .bold, design: .rounded))
            Spacer(minLength: 0)
            Button { step(1) } label: { Image(systemName: "chevron.right") }
                .disabled(isToday).accessibilityLabel("Next day")
        }
        .buttonStyle(.plain)
        .foregroundStyle(accent)
        .padding(.horizontal, 8)
    }

    private func step(_ n: Int) {
        guard let d = Calendar.current.date(byAdding: .day, value: n, to: day) else { return }
        withAnimation { day = d }
    }

    private var caughtUp: some View {
        VStack(spacing: 4) {
            AnimatedMoodMascot(mood: "Happy", size: 44, isActive: false).frame(width: 44, height: 44)
            Text("All caught up 💚").font(.headline)
            Text(people.isEmpty ? L("No new signals or moods.") : L("Tap a friend to say hi"))
                .font(.caption2).foregroundStyle(.secondary)
        }
        .multilineTextAlignment(.center)
        .frame(maxWidth: .infinity)
        .listRowBackground(Color.clear)
    }

    @ViewBuilder private func row(_ item: Item) -> some View {
        switch item {
        case .reaction(let reaction):
            NavigationLink(value: reaction) {
                rowLabel(emoji: reaction.emoji, mood: nil, name: reaction.name, detail: "\(reaction.subtitle) · \(Self.ago(reaction.at))", new: true)
            }
            .listRowBackground(RoundedRectangle(cornerRadius: 12).fill(accent.opacity(0.28)))
            .accessibilityLabel("\(reaction.name) \(reaction.emoji), \(reaction.subtitle), \(Self.ago(reaction.at))")
        case .mood(let mood):
            let new = mood.myEmoji == nil && !replies.seen.contains(mood.id)
            Button { openMood = mood } label: {
                rowLabel(emoji: nil, mood: mood.mood, name: mood.name,
                         detail: "Feels \(MoodLabel.display(mood.mood))" + (mood.myEmoji.map { " · you sent \($0)" } ?? " · \(Self.ago(mood.sharedAt))"), new: new)
            }
            .listRowBackground(RoundedRectangle(cornerRadius: 12).fill(new ? accent.opacity(0.28) : Color.white.opacity(0.1)))
            .accessibilityLabel("\(mood.name) is feeling \(MoodLabel.display(mood.mood)). \(mood.myEmoji.map { "You responded \($0)" } ?? "Respond")")
        }
    }

    private func rowLabel(emoji: String?, mood: String?, name: String, detail: String, new: Bool) -> some View {
        HStack(spacing: 6) {
            if let mood {
                AnimatedMoodMascot(mood: mood, size: 28, isActive: false).frame(width: 28, height: 28)
            } else {
                Text(emoji ?? "").font(.system(size: 22))
            }
            VStack(alignment: .leading, spacing: 1) {
                Text(name).font(.system(size: 15, weight: .semibold)).lineLimit(1)
                Text(detail).font(.system(size: 11)).foregroundStyle(.secondary).lineLimit(1)
            }
            Spacer(minLength: 0)
            if new { Circle().fill(accent).frame(width: 7, height: 7) }
        }
    }

    static func ago(_ date: Date, now: Date = Date()) -> String {
        let seconds = max(0, Int(now.timeIntervalSince(date)))
        if seconds < 60 { return "now" }
        if seconds < 3600 { return "\(seconds / 60)m" }
        if seconds < 86400 { return "\(seconds / 3600)h" }
        return "\(seconds / 86400)d"
    }
}

/// A friend's MoodPal for their latest mood, or their initial.
struct WatchPersonAvatar: View {
    let person: WatchCirclePerson
    let mood: String?
    let size: CGFloat
    let accent: Color
    var body: some View {
        Group {
            if let mood {
                AnimatedMoodMascot(mood: mood, size: size, isActive: false)
            } else {
                Text(String(person.name.prefix(1)).uppercased())
                    .font(.system(size: size * 0.45, weight: .bold, design: .rounded))
                    .foregroundStyle(.white)
                    .frame(width: size, height: size)
                    .background(Circle().fill(accent.opacity(0.5)))
            }
        }
        .frame(width: size, height: size)
    }
}

/// One friend: their pal and mood, anything new from them, one-tap replies and Little Signals.
struct WatchFriendCard: View {
    let person: WatchCirclePerson
    @ObservedObject private var circle = WatchCircleStore.shared
    @ObservedObject private var replies = WatchMoodReplies.shared
    @ObservedObject private var sync = WatchThemeSync.shared
    @State private var burst: String?
    @State private var note: String?
    private let accent = WatchTheme.loadSaved().accent

    private var mood: WatchFriendMood? { replies.latestMood(person) }
    private var news: [WatchReaction] { circle.unread.filter { $0.name == person.name } }

    var body: some View {
        ScrollView {
            VStack(spacing: 8) {
                WatchPersonAvatar(person: person, mood: mood?.mood, size: 60, accent: accent)
                if let mood {
                    Text("\(person.name) feels \(MoodLabel.display(mood.mood))").font(.headline).multilineTextAlignment(.center)
                    Text(WatchCircleList.ago(mood.sharedAt) == "now" ? L("Just now") : String(format: L("%@ ago"), WatchCircleList.ago(mood.sharedAt)))
                        .font(.caption2).foregroundStyle(.secondary)
                } else {
                    Text(person.name).font(.headline)
                }
                ForEach(news) { r in
                    NavigationLink(value: r) {
                        Text("\(r.emoji) \(r.subtitle) · \(WatchCircleList.ago(r.at))")
                            .font(.system(size: 12, weight: .semibold)).lineLimit(1)
                            .padding(.horizontal, 10).padding(.vertical, 5)
                            .background(Capsule().fill(accent.opacity(0.3)))
                    }
                    .buttonStyle(.plain)
                }
                if let mood, !sync.moodOnly {
                    HStack(spacing: 5) {
                        ForEach(Array(WatchMoodReactions.free(for: mood.mood).prefix(4)), id: \.self) { emoji in
                            Button { react(mood, emoji) } label: {
                                Text(emoji).font(.system(size: 20))
                                    .frame(width: 36, height: 36)
                                    .background(Circle().fill(mood.myEmoji == emoji ? accent.opacity(0.5) : Color.white.opacity(0.14)))
                            }
                            .buttonStyle(.plain)
                            .disabled(replies.sending != nil)
                            .accessibilityLabel(WatchMoodReactions.labels[emoji] ?? emoji)
                        }
                    }
                    NavigationLink { WatchMoodReplyView(mood: mood) } label: {
                        Text("More reactions").font(.caption2.weight(.semibold)).foregroundStyle(accent)
                    }
                    .buttonStyle(.plain)
                }
                if !person.id.isEmpty && !sync.moodOnly {
                    NavigationLink { WatchSendSignalView(person: person) } label: {
                        Label("Send a Signal", systemImage: "heart.circle.fill")
                    }
                    .buttonStyle(DuoButtonStyle(color: accent))
                    .padding(.top, 4)
                }
                if let note { Text(note).font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center) }
            }
            .frame(maxWidth: .infinity)
        }
        .overlay { if let burst { FloatingEmojiBurst(emojis: [burst], duration: 1.4).allowsHitTesting(false) } }
        .navigationTitle(person.name)
        .onAppear { if let mood { replies.markSeen(mood.id) } }
    }

    private func react(_ mood: WatchFriendMood, _ emoji: String) {
        Task { @MainActor in
            if await replies.react(mood, emoji: emoji) {
                WKInterfaceDevice.current().play(.success)
                circle.markRead(from: person.name)
                burst = emoji
                try? await Task.sleep(for: .seconds(1.5))
                burst = nil
            } else {
                WKInterfaceDevice.current().play(.failure)
                note = "Couldn't send. Check your connection and try again."
            }
        }
    }
}

/// One-tap Little Signals for one friend.
struct WatchSendSignalView: View {
    let person: WatchCirclePerson
    @ObservedObject private var replies = WatchMoodReplies.shared
    @Environment(\.dismiss) private var dismiss
    @State private var burst: String?
    @State private var note: String?
    private let columns = Array(repeating: GridItem(.flexible(), spacing: 6), count: 3)

    var body: some View {
        ScrollView {
            VStack(spacing: 8) {
                Text("Send \(person.name) a Signal").font(.footnote.weight(.semibold)).multilineTextAlignment(.center)
                LazyVGrid(columns: columns, spacing: 6) {
                    ForEach(WatchSignals.free, id: \.id) { signal in
                        Button { send(signal.id, signal.emoji) } label: {
                            Text(signal.emoji).font(.system(size: 24))
                                .frame(maxWidth: .infinity, minHeight: 44)
                                .background(Circle().fill(Color.white.opacity(0.14)))
                        }
                        .buttonStyle(.plain)
                        .disabled(replies.sending != nil)
                        .accessibilityLabel(signal.label)
                    }
                }
                if let note { Text(note).font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center) }
            }
        }
        .overlay { if let burst { FloatingEmojiBurst(emojis: [burst], duration: 1.2).allowsHitTesting(false) } }
        .navigationTitle("Signal")
    }

    private func send(_ id: String, _ emoji: String) {
        Task { @MainActor in
            if await replies.sendSignal(to: person.id, signal: id) {
                WKInterfaceDevice.current().play(.success)
                WatchCircleStore.shared.markRead(from: person.name)
                burst = emoji
                note = "Sent to \(person.name)!"
                try? await Task.sleep(for: .seconds(1.3))
                dismiss()
            } else {
                WKInterfaceDevice.current().play(.failure)
                note = "Couldn't send. Check your connection and try again."
            }
        }
    }
}

/// A friend's mood arriving while MoodPals is open: their pal pops in for a few seconds.
struct WatchMoodPopIn: View {
    let mood: WatchFriendMood
    let sayHi: () -> Void
    let close: () -> Void
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var hop = false
    private let accent = WatchTheme.loadSaved().accent

    var body: some View {
        ZStack {
            Color.black.opacity(0.85).ignoresSafeArea().onTapGesture(perform: close)
            VStack(spacing: 6) {
                AnimatedMoodMascot(mood: mood.mood, size: 70).frame(width: 70, height: 70)
                    .offset(y: hop ? -6 : 0)
                Text("\(mood.name) is feeling \(MoodLabel.display(mood.mood))")
                    .font(.headline).multilineTextAlignment(.center)
                Button("Say hi", action: sayHi).buttonStyle(DuoButtonStyle(color: accent, compact: true))
            }
            .padding(.horizontal, 8)
        }
        .onAppear {
            guard !reduceMotion else { return }
            withAnimation(.spring(response: 0.3, dampingFraction: 0.4).repeatCount(2, autoreverses: true)) { hop = true }
        }
    }
}

struct WatchReactionDetail: View {
    let reaction: WatchReaction

    var body: some View {
        ScrollView {
            VStack(spacing: 4) {
                Text(reaction.name).font(.headline).lineLimit(1)
                Text(reaction.emoji).font(.system(size: 36))
                if let label = reaction.label {
                    Text(label).font(.system(size: 15, weight: .semibold, design: .rounded))
                        .multilineTextAlignment(.center)
                }
                if let mood = reaction.mood {
                    AnimatedMoodMascot(mood: mood, size: 70)
                        .frame(width: 70, height: 70)
                    Text("Your \(MoodLabel.display(mood).lowercased()) mood").font(.caption2).foregroundStyle(.secondary)
                } else {
                    Text("Little Signal").font(.caption2).foregroundStyle(.secondary)
                }
                Text(reaction.at, style: .relative).font(.caption2).foregroundStyle(.secondary)
            }
            .frame(maxWidth: .infinity)
        }
        .onAppear { WatchCircleStore.shared.markRead(reaction) }
    }
}


// MARK: - Respond to a friend's mood (own watch only; family watches can't respond)

struct WatchFriendMood: Identifiable, Hashable {
    let id: String
    var ownerId = ""
    let name: String
    let mood: String
    let sharedAt: Date
    var myEmoji: String?
}

/// Mirrors MOOD_REACTIONS / PLUS_MOOD_REACTIONS / REACTION_LABELS in LittleSignalsData.ts.
enum WatchMoodReactions {
    static let free: [String: [String]] = [
        "Joyful": ["❤️", "🫶", "💪", "🫂"], "Calm": ["❤️", "🫶", "🌿", "🫂"], "Sad": ["❤️", "🫂", "🫶", "🌿"],
        "Angry": ["🫂", "🫶", "🌿", "❤️"], "Anxious": ["🫂", "🌿", "🫶", "❤️"], "Tired": ["🌙", "🫂", "❤️", "🫶"],
    ]
    static let plusExtra: [String: [String]] = [
        "Joyful": ["🤩", "🥳", "🎉", "🔥", "🌟", "🙌", "💃", "🌈"],
        "Calm": ["🪷", "🧘", "🌊", "🍃", "🕊️", "☁️", "🌸", "😌"],
        "Sad": ["💙", "🤗", "🧸", "🌻", "🌈", "🕯️", "💐", "☕"],
        "Angry": ["🧊", "🌬️", "🫧", "🤝", "🧘", "🌊", "🦾", "🕊️"],
        "Anxious": ["🦋", "🌬️", "🫧", "🤝", "🧘", "☁️", "🐢", "🍵"],
        "Tired": ["😴", "💤", "🛌", "🦥", "☕", "🍵", "🌌", "⭐"],
    ]
    static let labels: [String: String] = english.mapValues { L($0) }
    private static let english: [String: String] = [
        "❤️": "Thinking of you", "🫶": "Here for you", "💪": "You've got this", "🫂": "Sending a hug", "🌿": "Take a breath",
        "🌙": "Rest well", "🤩": "You're amazing", "🥳": "Celebrating with you", "🎉": "So happy for you", "🔥": "You're on fire",
        "🌟": "Proud of you", "🙌": "Love this", "💃": "Dance it out", "🌈": "Better days ahead", "🪷": "Inner peace",
        "🧘": "Stay centered", "🌊": "Go with the flow", "🍃": "Peace to you", "🕊️": "Sending peace", "☁️": "Take it easy",
        "🌸": "So peaceful", "😌": "Love this calm", "💙": "You're not alone", "🤗": "Sending a hug", "🧸": "Sending comfort",
        "🌻": "Brighter days ahead", "🕯️": "Holding space for you", "💐": "Flowers for you", "☕": "Coffee's on me",
        "🧊": "Cool down", "🌬️": "Breathe it out", "🫧": "Let it go", "🤝": "I've got your back", "🦾": "Stronger than this",
        "🦋": "You'll get through this", "🐢": "One step at a time", "🍵": "Tea time", "😴": "Get some sleep", "💤": "Sweet dreams",
        "🛌": "Rest up", "🦥": "Slow down", "🌌": "Peaceful night", "⭐": "You did enough today",
    ]
    static func free(for mood: String) -> [String] { free[mood] ?? free["Calm"]! }
    static func plus(for mood: String) -> [String] { plusExtra[mood] ?? plusExtra["Calm"]! }
}

@MainActor
final class WatchMoodReplies: ObservableObject {
    static let shared = WatchMoodReplies()
    @Published private(set) var moods: [WatchFriendMood] = []
    @Published private(set) var plus = false
    @Published private(set) var sending: String?
    /// Family and friends, for the faces across the top of Circle.
    @Published private(set) var people: [WatchCirclePerson] = []
    /// Moods already opened on this watch (their dot clears).
    @Published private(set) var seen: Set<String> = Set(UserDefaults.standard.stringArray(forKey: "circle.seenMoods") ?? [])
    private var sync: WatchThemeSync { .shared }

    func latestMood(_ person: WatchCirclePerson) -> WatchFriendMood? {
        moods.filter { person.id.isEmpty ? $0.name == person.name : $0.ownerId == person.id }.max { $0.sharedAt < $1.sharedAt }
    }

    func hasNew(_ person: WatchCirclePerson, unread: [WatchReaction]) -> Bool {
        if unread.contains(where: { $0.name == person.name }) { return true }
        guard let mood = latestMood(person) else { return false }
        return mood.myEmoji == nil && !seen.contains(mood.id) && Calendar.current.isDateInToday(mood.sharedAt)
    }

    func markSeen(_ id: String) {
        guard !seen.contains(id) else { return }
        seen.insert(id)
        UserDefaults.standard.set(Array(seen.suffix(200)), forKey: "circle.seenMoods")
    }

    /// Same RPC as the iPhone; the server checks the recipient is a friend and the signal is allowed.
    func sendSignal(to id: String, signal: String) async -> Bool {
        guard sending == nil, !sync.moodOnly, !id.isEmpty else { return false }
        sending = id
        defer { sending = nil }
        do {
            _ = try await sync.rpc("circle_send_signal", ["p_recipients": [id], "p_signal": signal])
            return true
        } catch {
            NSLog("[WatchCircle] Signal failed: %@", error.localizedDescription)
            return false
        }
    }

    func refresh() async {
        guard !sync.moodOnly, sync.connected, !sync.accountId.isEmpty else { moods = []; return }
        let uid = sync.accountId
        let now = ISO8601DateFormatter().string(from: Date())
        do {
            async let shared = sync.restRequest("/rest/v1/circle_shared_moods?select=id,owner_id,mood,shared_at&owner_id=neq.\(uid)&stopped_at=is.null&expires_at=gt.\(now)&order=shared_at.desc&limit=30", method: "GET")
            async let mine = sync.restRequest("/rest/v1/circle_reactions?select=shared_mood_id,emoji&reactor_id=eq.\(uid)", method: "GET")
            async let friends = sync.rpc("circle_friends", [:])
            async let family = sync.rpc("circle_family_names", [:])
            async let entitlement = sync.restRequest("/rest/v1/plus_entitlements?select=is_active,expires_at&user_id=eq.\(uid)&limit=1", method: "GET")
            let (sharedData, mineData, friendData, familyData, plusData) = try await (shared, mine, friends, family, entitlement)
            var names: [String: String] = [:]
            var everyone: [WatchCirclePerson] = []
            for row in Self.rows(familyData) + Self.rows(friendData) {
                guard let id = (row["profile_id"] ?? row["friend_id"]) as? String, let n = row["display_name"] as? String else { continue }
                if names[id] == nil { everyone.append(WatchCirclePerson(id: id, name: n)) }
                names[id] = n
            }
            people = everyone
            var reacted: [String: String] = [:]
            for row in Self.rows(mineData) { if let id = row["shared_mood_id"] as? String, let e = row["emoji"] as? String { reacted[id] = e } }
            moods = Self.rows(sharedData).compactMap { row in
                guard let id = row["id"] as? String, let mood = row["mood"] as? String else { return nil }
                let owner = row["owner_id"] as? String ?? ""
                return WatchFriendMood(id: id, ownerId: owner, name: names[owner] ?? "A friend", mood: mood,
                                       sharedAt: WatchThemeSync.parseTimestamp(row["shared_at"] as? String) ?? Date(),
                                       myEmoji: reacted[id])
            }
            plus = Self.rows(plusData).contains { row in
                guard row["is_active"] as? Bool == true else { return false }
                guard let expires = WatchThemeSync.parseTimestamp(row["expires_at"] as? String) else { return true }
                return expires > Date()
            }
        } catch {
            NSLog("[WatchCircle] Moods failed: %@", error.localizedDescription)
        }
    }

    /// Same upsert as the iPhone; the server checks the emoji is allowed for this account (free list or Plus).
    func react(_ mood: WatchFriendMood, emoji: String) async -> Bool {
        guard sending == nil, !sync.moodOnly else { return false }
        sending = mood.id
        defer { sending = nil }
        let row: [String: Any] = ["shared_mood_id": mood.id, "reactor_id": sync.accountId, "emoji": emoji, "style": "standard",
                                  "updated_at": ISO8601DateFormatter().string(from: Date())]
        do {
            let body = try JSONSerialization.data(withJSONObject: [row])
            _ = try await sync.restRequest("/rest/v1/circle_reactions?on_conflict=shared_mood_id,reactor_id", method: "POST", body: body,
                                           headers: ["Prefer": "resolution=merge-duplicates,return=minimal"])
            if let i = moods.firstIndex(where: { $0.id == mood.id }) { moods[i].myEmoji = emoji }
            return true
        } catch {
            NSLog("[WatchCircle] Reaction failed: %@", error.localizedDescription)
            return false
        }
    }

    private static func rows(_ data: Data) -> [[String: Any]] {
        (try? JSONSerialization.jsonObject(with: data)) as? [[String: Any]] ?? []
    }
}

struct WatchMoodReplyView: View {
    let mood: WatchFriendMood
    @ObservedObject private var replies = WatchMoodReplies.shared
    @Environment(\.dismiss) private var dismiss
    @State private var note: String?
    @State private var burst: String?

    private var current: String? { replies.moods.first { $0.id == mood.id }?.myEmoji ?? mood.myEmoji }
    private let columns = Array(repeating: GridItem(.flexible(), spacing: 6), count: 3)

    var body: some View {
        ScrollView {
            VStack(spacing: 8) {
                AnimatedMoodMascot(mood: mood.mood, size: 54).frame(width: 54, height: 54)
                Text("\(mood.name) · \(MoodLabel.display(mood.mood))")
                    .font(.footnote.weight(.semibold))
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
                LazyVGrid(columns: columns, spacing: 6) {
                    ForEach(WatchMoodReactions.free(for: mood.mood), id: \.self) { cell($0, locked: false) }
                    ForEach(WatchMoodReactions.plus(for: mood.mood), id: \.self) { cell($0, locked: !replies.plus) }
                }
                if let note {
                    Text(note).font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center)
                }
            }
        }
        .overlay { if let burst { FloatingEmojiBurst(emojis: [burst], duration: 1.2).allowsHitTesting(false) } }
        .navigationTitle("Respond")
        .onAppear { replies.markSeen(mood.id) }
    }

    private func cell(_ emoji: String, locked: Bool) -> some View {
        Button { send(emoji, locked: locked) } label: {
            Text(emoji)
                .font(.system(size: 26))
                .opacity(locked ? 0.4 : 1)
                .frame(maxWidth: .infinity, minHeight: 42)
                .background(RoundedRectangle(cornerRadius: 12)
                    .fill(current == emoji ? Color(red: 0.30, green: 0.73, blue: 0.50).opacity(0.4) : Color.white.opacity(0.12)))
                .overlay(alignment: .topTrailing) {
                    if locked {
                        Image(systemName: "lock.fill").font(.system(size: 8, weight: .bold)).padding(4).foregroundStyle(.white.opacity(0.8))
                    }
                }
        }
        .buttonStyle(.plain)
        .disabled(replies.sending != nil)
        .accessibilityLabel((WatchMoodReactions.labels[emoji] ?? emoji) + (locked ? L(", Plus") : ""))
    }

    private func send(_ emoji: String, locked: Bool) {
        if locked {
            WKInterfaceDevice.current().play(.failure)
            note = "Get MoodPals Plus on your iPhone for 12 emojis for every mood."
            return
        }
        Task { @MainActor in
            if await replies.react(mood, emoji: emoji) {
                WKInterfaceDevice.current().play(.success)
                WatchCircleStore.shared.markRead(from: mood.name)
                burst = emoji
                note = "Sent to \(mood.name)!"
                try? await Task.sleep(for: .seconds(1.3))
                dismiss()
            } else {
                WKInterfaceDevice.current().play(.failure)
                note = "Couldn't send. Check your connection and try again."
            }
        }
    }
}
