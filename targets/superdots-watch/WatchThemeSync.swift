import SwiftUI
import Security
import WatchKit

/// Authenticated direct sync for the standalone watchOS prototype.
/// The publishable key is public; tokens are stored in the user's Keychain.
/// Family watch sessions are mood-only: no HealthKit collection or health controls.
enum WatchProfile {
    static var moodOnly: Bool { UserDefaults.standard.bool(forKey: "watch_mood_only") }
}

@MainActor
final class WatchThemeSync: ObservableObject {
    static let shared = WatchThemeSync()
    @Published var connected = false
    @Published var busy = false
    @Published var moodLoaded = false
    @Published var sessionVerified = false
    @Published var needsReconnect = false
    @Published var syncWarning: String? = nil
    @Published private(set) var moodOnly = WatchProfile.moodOnly
    @Published var message = "Connect your account to sync mood and health readings."
    private let base = URL(string: "https://hzoauxxpvrgahlavxmvp.supabase.co")!
    private let publishableKey = "sb_publishable_pPPqosRo1SqwrbW-8MWURA_UxTED6Vs"
    private var accessToken = ""
    private var refreshToken = ""
    private var userId = ""

    init() {
        accessToken = secret("watch_access") ?? ""
        refreshToken = secret("watch_refresh") ?? ""
        userId = secret("watch_user") ?? ""
        pairingId = secret("watch_pairing_id") ?? ""
        connected = !refreshToken.isEmpty && !userId.isEmpty
        WatchPhoneLink.shared.onPairingRequested = { [weak self] in
            Task { @MainActor in
                guard let self, !self.connected || self.needsReconnect, !self.pairingActive, !self.busy else { return }
                await self.startPairing()
            }
        }
    }

    func signIn(email: String, password: String, store: WatchStore) async {
        busy = true
        defer { busy = false }
        do {
            let payload = try JSONSerialization.data(withJSONObject: ["email":email,"password":password])
            let response = try await request("/auth/v1/token?grant_type=password",method:"POST",body:payload,authenticated:false)
            try loadSession(response)
            connected = true
            message = "Connected to MoodPals."
            await refresh(store:store)
        } catch { message = "Sign-in failed: \(error.localizedDescription)" }
    }

    func refresh(store: WatchStore) async {
        guard connected, !busy else { return }
        busy = true
        defer { busy = false }
        syncWarning = nil
        // Auth success is independent of journal, health or pairing API health.
        do {
            try await renewIfNeeded()
            let profile = try await request("/auth/v1/user",method:"GET")
            let identity = try JSONSerialization.jsonObject(with:profile) as? [String:Any]
            guard let verifiedID = identity?["id"] as? String, verifiedID == userId else {
                throw SyncError.badResponse
            }
            sessionVerified = true
            needsReconnect = false
        } catch {
            sessionVerified = false
            if case SyncError.server(let status, let endpoint, let detail) = error,
               endpoint.contains("/auth/v1/user"), status == 401 || status == 403 || status == 404,
               detail.contains("user_not_found") || detail.contains("does not exist") {
                // The profile was removed on the server; drop credentials and queued events.
                signOut()
                message = "This watch's profile was removed."
                return
            }
            if case SyncError.server(let status, let endpoint, let detail) = error,
               endpoint.contains("/auth/v1/token"),
               (status == 400 || status == 401),
               (detail.contains("refresh_token_not_found") || detail.contains("invalid_grant") || detail.contains("Invalid Refresh Token")) {
                needsReconnect = true
                connected = false
                message = "Session expired. Reconnect with a new code."
                NSLog("[WatchSync] Stored refresh token expired; new pairing required")
                return
            }
            syncWarning = "Account verification failed: \(error.localizedDescription)"
            message = syncWarning ?? "Account verification failed"
            NSLog("[WatchSync] Auth verification failed: %@", error.localizedDescription)
            return
        }
        if !pairingId.isEmpty {
            do {
                let body = try JSONSerialization.data(withJSONObject:["action":"status","id":pairingId])
                let statusData = try await request("/functions/v1/watch-pairing",method:"POST",body:body)
                let status = try JSONSerialization.jsonObject(with:statusData) as? [String:Any]
                if let flag = status?["moodOnly"] as? Bool { setMoodOnly(flag) }
                if status?["active"] as? Bool == false {
                    // Only an explicit inactive response is a revocation.
                    signOut()
                    message = "This watch was disconnected from your iPhone."
                    return
                }
            } catch {
                NSLog("[WatchSync] Pairing status unavailable: %@", error.localizedDescription)
                syncWarning = "Pairing check: \(error.localizedDescription)"
            }
        }
        do {
            try await reconcileMood(store: store)
            moodLoaded = true
        } catch {
            NSLog("[WatchSync] Mood sync failed: %@", error.localizedDescription)
            syncWarning = [syncWarning, "Mood: \(error.localizedDescription)"].compactMap{$0}.joined(separator:"; ")
        }
        do {
            let data = try await request("/rest/v1/user_settings?select=watch_theme,water_tap_oz,caffeine_tap_mg&user_id=eq.\(userId)&limit=1",method:"GET")
            let rows = try JSONSerialization.jsonObject(with:data) as? [[String:Any]] ?? []
            if let id = rows.first?["watch_theme"] as? String, id != store.theme.id { store.applyTheme(id) }
            for key in ["water_tap_oz", "caffeine_tap_mg"] {
                if let v = (rows.first?[key] as? NSNumber)?.doubleValue { UserDefaults.standard.set(v, forKey: key) }
            }
        } catch {
            NSLog("[WatchSync] Theme sync failed: %@", error.localizedDescription)
        }
        do {
                let healthData = try await request("/rest/v1/wellness_readings?select=metric,value,recorded_at&user_id=eq.\(userId)&source=eq.healthkit&metric=in.(hrv,resting_heart_rate,steps,sleep_minutes)&order=recorded_at.desc&limit=500",method:"GET")
                let healthRows = try JSONSerialization.jsonObject(with:healthData) as? [[String:Any]] ?? []
                store.hrvHistory = []
                store.restingHeartHistory = []
                store.latestHRV = nil
                store.latestRestingHeartRate = nil
                store.latestSteps = nil
                store.latestSleepMinutes = nil
                var sleepAt: Date? = nil, stepsAt: Date? = nil
                for reading in healthRows {
                    guard let metric = reading["metric"] as? String else { continue }
                    let raw = reading["value"]
                    let number = (raw as? NSNumber)?.doubleValue ?? Double(String(describing: raw ?? ""))
                    guard let number else { continue }
                    if let dateText = reading["recorded_at"] as? String {
                        let formatter = ISO8601DateFormatter()
                        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
                        let timestamp = formatter.date(from: dateText)
                            ?? ISO8601DateFormatter().date(from: dateText)
                        if let date = timestamp {
                            if metric == "hrv" { store.hrvHistory.append((value:number,date:date)) }
                            if metric == "resting_heart_rate" { store.restingHeartHistory.append((value:number,date:date)) }
                            if metric == "sleep_minutes" && sleepAt == nil { sleepAt = date }
                            if metric == "steps" && stepsAt == nil { stepsAt = date }
                        }
                    }
                    if metric == "hrv" && store.latestHRV == nil { store.latestHRV = number }
                    if metric == "resting_heart_rate" && store.latestRestingHeartRate == nil { store.latestRestingHeartRate = number }
                    if metric == "steps" && store.latestSteps == nil { store.latestSteps = number }
                    if metric == "sleep_minutes" && store.latestSleepMinutes == nil { store.latestSleepMinutes = number }
                }
                // Apple Watch keeps only about a week of HealthKit history, so the 21-day baseline
                // also uses the iPhone's synced HealthKit readings.
                WatchStressStore.saveHistory(hrv: store.hrvHistory.map { HealthPoint(value: $0.value, date: $0.date) },
                                             rhr: store.restingHeartHistory.map { HealthPoint(value: $0.value, date: $0.date) })
                WidgetHealth.save(hrv: store.latestHRV, restingHeart: store.latestRestingHeartRate, steps: store.latestSteps, stepsAt: stepsAt, sleepMinutes: store.latestSleepMinutes, sleepAt: sleepAt)
                // Phone drink logs reach the watch-face totals on the regular sync too.
                await WatchDrinks.shared.refresh()
    
        } catch {
            NSLog("[WatchSync] Health sync failed: %@", error.localizedDescription)
            syncWarning = [syncWarning, "Health: \(error.localizedDescription)"].compactMap{$0}.joined(separator:"; ")
        }
        do {
            // Latest iPhone-computed (or previously uploaded watch) score; the newest reading wins.
            let data = try await request("/rest/v1/wellness_readings?select=value,recorded_at&user_id=eq.\(userId)&source=eq.computed&metric=eq.stress_score&order=recorded_at.desc&limit=1",method:"GET")
            let rows = try JSONSerialization.jsonObject(with:data) as? [[String:Any]] ?? []
            if let row = rows.first, let text = row["recorded_at"] as? String, let at = Self.parseDate(text) {
                let raw = row["value"]
                if let value = (raw as? NSNumber)?.doubleValue ?? Double(String(describing: raw ?? "")) {
                    WatchStressStore.offer(StressReading(score: Int(value.rounded()), at: at, source: .iphone))
                }
            }
        } catch {
            NSLog("[WatchSync] Stress sync failed: %@", error.localizedDescription)
        }
        await HealthStressMonitor.shared.recompute(upload: true)
        store.reloadStress()
        message = syncWarning.map { "Account verified. Sync issue: \($0)" } ?? "Connected and synced: \(store.currentMood)."
    }

    /// Applies the account's latest mood (the backend is authoritative) unless a newer mood was saved
    /// on this watch or delivered by the iPhone while the request was in flight.
    func reconcileMood(store: WatchStore?) async throws {
        let startVersion = SharedMoodStore.version
        let path = "/rest/v1/wellness_journal?select=mood,occurred_at&user_id=eq.\(userId)&mood=not.is.null&order=occurred_at.desc&limit=1"
        let data: Data
        do { data = try await request(path, method: "GET", timeout: 15) }
        catch SyncError.server(401, _, _) {
            try await renewIfNeeded()
            data = try await request(path, method: "GET", timeout: 15)
        }
        let rows = try JSONSerialization.jsonObject(with: data) as? [[String: Any]] ?? []
        guard let row = rows.first, let mood = row["mood"] as? String, !mood.isEmpty,
              let at = Self.parseTimestamp(row["occurred_at"] as? String) else { return }
        NSLog("[WatchSync] Latest mood from account: %@", mood)
        if let store { store.setMood(mood, at: at, if: .unchangedSince(version: startVersion)) }
        else { WatchMoodStore.save(mood, at: at, if: .unchangedSince(version: startVersion)) }
    }

    /// Mood-only reconcile for watchOS background refresh: one small request, no token rotation unless it expired.
    func backgroundReconcile() async {
        guard connected, !refreshToken.isEmpty, !userId.isEmpty else { return }
        do { try await reconcileMood(store: nil) }
        catch { NSLog("[WatchSync] Background mood reconcile failed: %@", error.localizedDescription) }
        await WatchCircleStore.shared.flushMoodShares()
    }

    /// Mood payloads from the iPhone are only applied for the account signed in on this watch.
    func isSignedIn(as user: String) -> Bool { connected && !userId.isEmpty && user == userId }

    func signOut() {
        WatchMoodStore.clear()
        for key in ["watch_access","watch_refresh","watch_user","watch_pairing_id"] { storeSecret(nil,for:key) }
        UserDefaults.standard.removeObject(forKey: Self.uploadedReadingsKey)
        UserDefaults.standard.removeObject(forKey: HealthStressMonitor.sleepCheckedKey)
        accessToken = ""; refreshToken = ""; userId = ""; pairingId = ""; pairingSecret = ""; pairingCode = ""; pairingActive = false; pairingConnecting = false; connected = false; moodLoaded = false; sessionVerified = false; needsReconnect = false; syncWarning = nil
        WatchCircleStore.shared.reset()
        WidgetHealth.clear()
        setMoodOnly(false)
        message = "Disconnected. Your watch will show local defaults."
    }

    /// Postgres timestamps can carry microseconds, which ISO8601DateFormatter rejects.
    static func parseTimestamp(_ text: String?) -> Date? {
        guard let text else { return nil }
        let trimmed = text.replacingOccurrences(of: #"\.\d+"#, with: "", options: .regularExpression)
        return ISO8601DateFormatter().date(from: trimmed)
    }

    // All requests use the current watch user's token; Supabase RLS restricts records.
    func submitMood(_ mood:String, answers:[String:String] = [:], store:WatchStore) async throws {
        try await renewIfNeeded()
        let payload = try JSONSerialization.data(withJSONObject:[
            "user_id":userId, "entry_type":"reflection", "body":"Watch mood check-in",
            "mood":mood, "reflection_answers":answers, "stress_factors":[]] as [String:Any])
        let data = try await request("/rest/v1/wellness_journal?select=occurred_at", method:"POST", body:payload, extraHeaders:["Prefer":"return=representation"])
        // The saved row's timestamp keeps the watch, iPhone and backend comparing the same clock.
        let row = (try? JSONSerialization.jsonObject(with:data) as? [[String:Any]])?.first
        let savedAt = Self.parseTimestamp(row?["occurred_at"] as? String) ?? Date()
        store.setMood(mood, at: savedAt, if: .always)
        moodLoaded = true
        Task { await reportLocation(force: true) }
    }

    /// Recoverable flag: child watch location tracking is deprecated.
    static let childLocationTrackingEnabled = false

    private var lastLocationReport: Date?

    /// Family watches share where they are with their owner when the app opens or a mood is set.
    func reportLocation(force: Bool = false) async {
        guard Self.childLocationTrackingEnabled, moodOnly, connected else { return }
        if !force, let last = lastLocationReport, Date().timeIntervalSince(last) < 300 { return }
        lastLocationReport = Date()
        guard let location = await WatchLocation.shared.current() else { return }
        do {
            _ = try await rpc("family_watch_report_location", [
                "p_lat": location.coordinate.latitude, "p_lon": location.coordinate.longitude,
                "p_accuracy": location.horizontalAccuracy])
        } catch { NSLog("[WatchSync] Location upload failed: %@", error.localizedDescription) }
    }

    /// Answers a parent's "where are you?" request (sent when they open this kid's profile) with a fresh location.
    func answerLocationRequest() async {
        guard Self.childLocationTrackingEnabled, moodOnly, connected else { return }
        guard let data = try? await rpc("family_watch_location_requested", [:]),
              (try? JSONSerialization.jsonObject(with: data, options: [.fragmentsAllowed])) as? Bool == true else { return }
        await reportLocation(force: true)
    }

    /// Saves a theme picked on the watch so the iPhone shows the same choice.
    func saveTheme(_ id: String) async throws {
        guard connected, !userId.isEmpty else { return }
        try await renewIfNeeded()
        let payload = try JSONSerialization.data(withJSONObject: ["watch_theme": id])
        _ = try await request("/rest/v1/user_settings?user_id=eq.\(userId)", method: "PATCH", body: payload)
    }

    /// Uploads a watch-computed score as a `computed` stress_score row. Idempotent via source_record_key.
    func uploadStress(score:Int, at:Date, key:String) async {
        await uploadReadings(raw: [], stress: (score, at, key))
    }

    private static let uploadedReadingsKey = "watch_uploaded_reading_keys"
    private var uploadingReadingKeys = Set<String>()

    /// Raw sample keys already uploaded (key -> sample time), so the 30 s refresh and HealthKit wakes don't resend them.
    private static func uploadedReadingKeys() -> [String:Double] {
        UserDefaults.standard.dictionary(forKey: uploadedReadingsKey) as? [String:Double] ?? [:]
    }

    private static func rememberUploadedReadings(_ keys:[String:Double]) {
        guard !keys.isEmpty else { return }
        let cutoff = Date().addingTimeInterval(-9 * 86400).timeIntervalSince1970
        let kept = uploadedReadingKeys().merging(keys) { $1 }.filter { $0.value >= cutoff }
        UserDefaults.standard.set(kept, forKey: uploadedReadingsKey)
    }

    /// Uploads watch HRV / resting heart rate samples as `healthkit` rows with the iPhone's keys ("hrv-<uuid>", "rest-<uuid>"),
    /// so the iPhone's charts and stress score keep working when Apple Health stops syncing the watch's data to the phone.
    /// Plus an optional `computed` stress_score row. One request; duplicates are ignored via source_record_key.
    func uploadReadings(raw:[(metric:String, point:HealthPoint)], stress:(score:Int, at:Date, key:String)?) async {
        guard !moodOnly, connected, !userId.isEmpty, !refreshToken.isEmpty else { return }
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let sent = Self.uploadedReadingKeys()
        var fresh:[String:Double] = [:]
        var rows:[[String:Any]] = raw.compactMap { item in
            guard !item.point.uuid.isEmpty, item.point.value > 0, let prefix = ["hrv":"hrv","resting_heart_rate":"rest"][item.metric] else { return nil }
            let key = "\(prefix)-\(item.point.uuid)"
            guard sent[key] == nil, fresh[key] == nil, !uploadingReadingKeys.contains(key) else { return nil }
            fresh[key] = item.point.date.timeIntervalSince1970
            return ["user_id":userId,"metric":item.metric,"value":(item.point.value*100).rounded()/100,"source":"healthkit",
                    "source_record_key":key,"recorded_at":formatter.string(from:item.point.date)]
        }
        if let stress {
            rows.append(["user_id":userId,"metric":"stress_score","value":stress.score,"source":"computed",
                         "source_record_key":stress.key,"recorded_at":formatter.string(from:stress.at)])
        }
        await postReadings(rows, fresh: fresh, summary: "stress \(stress.map { "\($0.score)" } ?? "none")")
    }

    /// True when this device should show the stress alert (see claim_stress_alert).
    func claimStressAlert(score: Int, sampleAt: Date) async -> Bool {
        guard !moodOnly, !userId.isEmpty else { return false }
        let params: [String: Any] = ["score": score, "from_watch": true, "sample_at": ISO8601DateFormatter().string(from: sampleAt)]
        guard let data = try? await rpc("claim_stress_alert", params) else { return false }
        return (try? JSONSerialization.jsonObject(with: data, options: [.fragmentsAllowed])) as? Bool == true
    }

    /// Uploads watch sleep nights with the iPhone's keys ("sleep-<day>", "sleep-deep-<day>", ...). Insert-only, so Apple Health on
    /// the iPhone stays primary: a night the iPhone already saved is kept, and the iPhone's next sync overwrites a watch row.
    /// Returns false when the upload could not run (not signed in, or the request failed).
    func uploadSleep(_ nights:[SleepNight]) async -> Bool {
        guard !moodOnly, connected, !userId.isEmpty, !refreshToken.isEmpty else { return false }
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let sent = Self.uploadedReadingKeys()
        var fresh:[String:Double] = [:]
        var rows:[[String:Any]] = []
        for night in nights {
            for row in night.rows {
                let key = "\(row.prefix)-\(night.key)"
                guard sent[key] == nil, !uploadingReadingKeys.contains(key) else { continue }
                fresh[key] = night.at.timeIntervalSince1970
                rows.append(["user_id":userId,"metric":row.metric,"value":row.minutes,"source":"healthkit",
                             "source_record_key":key,"recorded_at":formatter.string(from:night.at)])
            }
        }
        return await postReadings(rows, fresh: fresh, summary: "sleep")
    }

    /// One insert-only PostgREST POST; rows whose source_record_key already exists are ignored.
    @discardableResult
    private func postReadings(_ rows:[[String:Any]], fresh:[String:Double], summary:String) async -> Bool {
        guard !rows.isEmpty else { return true }
        uploadingReadingKeys.formUnion(fresh.keys)
        defer { uploadingReadingKeys.subtract(fresh.keys) }
        let path = "/rest/v1/wellness_readings?on_conflict=user_id,source,metric,source_record_key"
        let headers = ["Prefer":"resolution=ignore-duplicates,return=minimal"]
        do {
            let body = try JSONSerialization.data(withJSONObject:rows)
            do { _ = try await request(path,method:"POST",body:body,extraHeaders:headers,timeout:8) }
            catch SyncError.server(401, _, _) {
                try await renewIfNeeded()
                _ = try await request(path,method:"POST",body:body,extraHeaders:headers,timeout:8)
            }
            Self.rememberUploadedReadings(fresh)
            NSLog("[WatchSync] Uploaded %ld readings (%@)", rows.count, summary)
            return true
        } catch {
            NSLog("[WatchSync] Reading upload failed: %@", error.localizedDescription)
            return false
        }
    }

    static func parseDate(_ text:String) -> Date? {
        let fractional = ISO8601DateFormatter()
        fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return fractional.date(from:text) ?? ISO8601DateFormatter().date(from:text)
    }

    func questions(for mood:String) async throws -> [[String:Any]] {
        let data = try await spiritualCall(["action":"questions", "mood":mood, "useHistory":false])
        let obj = try JSONSerialization.jsonObject(with:data) as? [String:Any] ?? [:]
        return obj["items"] as? [[String:Any]] ?? []
    }

    func recommend(for mood:String, answers:[String:String]) async throws -> [String:Any] {
        let data = try await spiritualCall(["action":"recommend", "mood":mood, "answers":answers, "useHistory":false])
        return try JSONSerialization.jsonObject(with:data) as? [String:Any] ?? [:]
    }

    func savedVerses() async throws -> [[String:Any]] {
        try await renewIfNeeded()
        let path="/rest/v1/scripture_favorites?select=passage_id,scripture_passages(id,reference,verse_text,translation,source_url)&user_id=eq.\(userId)&order=created_at.desc&limit=30"
        let data=try await request(path, method:"GET")
        return try JSONSerialization.jsonObject(with:data) as? [[String:Any]] ?? []
    }

    func saveVerse(_ passageId:Int) async throws {
        try await renewIfNeeded()
        let payload=try JSONSerialization.data(withJSONObject:["user_id":userId,"passage_id":passageId])
        _ = try await request("/rest/v1/scripture_favorites?on_conflict=user_id,passage_id",method:"POST",body:payload,extraHeaders:["Prefer":"resolution=merge-duplicates"])
    }

    func latestVerse() async throws -> [String:Any]? {
        let saved=try await savedVerses()
        if let row=saved.first,let p=row["scripture_passages"] as? [String:Any] { return p }
        return nil
    }

    func journal(_ note:String) async throws {
        try await renewIfNeeded()
        let payload=try JSONSerialization.data(withJSONObject:["user_id":userId,"entry_type":"reflection","body":String(note.prefix(1000))])
        _ = try await request("/rest/v1/wellness_journal",method:"POST",body:payload)
    }

    func moodHistory() async throws -> [[String:Any]] {
        try await renewIfNeeded()
        let data=try await request("/rest/v1/wellness_journal?select=mood,occurred_at&user_id=eq.\(userId)&mood=not.is.null&order=occurred_at.desc&limit=365",method:"GET")
        return try JSONSerialization.jsonObject(with:data) as? [[String:Any]] ?? []
    }

    private func spiritualCall(_ object:[String:Any]) async throws -> Data {
        try await renewIfNeeded()
        return try await request("/functions/v1/spiritual-reading",method:"POST",body:JSONSerialization.data(withJSONObject:object))
    }

    @Published var pairingCode = ""
    @Published var pairingActive = false
    @Published var pairingConnecting = false
    private var pairingId = ""
    private var pairingSecret = ""

    private func setMoodOnly(_ value: Bool) {
        UserDefaults.standard.set(value, forKey: "watch_mood_only")
        moodOnly = value
    }

    func startPairing() async {
        busy=true
        defer {busy=false}
        do {
            let family=await WatchPhoneLink.shared.isFamilyWatch()
            let body=try JSONSerialization.data(withJSONObject:["action":"start","family":family,"deviceName":WKInterfaceDevice.current().name.isEmpty ? "Apple Watch" : WKInterfaceDevice.current().name])
            let data=try await request("/functions/v1/watch-pairing",method:"POST",body:body,authenticated:false)
            guard let obj=try JSONSerialization.jsonObject(with:data) as? [String:Any],
              let id=obj["id"] as? String,let secret=obj["secret"] as? String,let code=obj["code"] as? String else {throw SyncError.badResponse}
            pairingId=id;pairingSecret=secret
            needsReconnect=false
            pairingConnecting=false
            pairingCode=code
            pairingActive=true
            WatchPhoneLink.shared.offer(id:id,secret:secret)
            message="Open MoodPals on your iPhone to link automatically."
        }catch{message="Pairing failed: \(error.localizedDescription)"}
    }

    func pollPairing(store:WatchStore) async {
        guard pairingActive,!pairingId.isEmpty else{return}
        do {
            let body=try JSONSerialization.data(withJSONObject:["action":"poll","id":pairingId,"secret":pairingSecret])
            let data=try await request("/functions/v1/watch-pairing",method:"POST",body:body,authenticated:false)
            guard let obj=try JSONSerialization.jsonObject(with:data) as? [String:Any] else{return}
            let status=obj["status"] as? String ?? ""
            if status=="expired" {pairingActive=false;await startPairing();return}
            if status=="approved",let hash=obj["tokenHash"] as? String {
                pairingConnecting=true
                message="Connecting your watch…"
                let started=Date()
                let verify=try JSONSerialization.data(withJSONObject:["token_hash":hash,"type":"magiclink"])
                let session=try await request("/auth/v1/verify",method:"POST",body:verify,authenticated:false)
                try loadSession(session)
                // Mark the request claimed before pairingActive=false dismisses the pairing view and cancels this task.
                let completed=try JSONSerialization.data(withJSONObject:["action":"complete","id":pairingId,"secret":pairingSecret])
                _ = try? await request("/functions/v1/watch-pairing",method:"POST",body:completed)
                setMoodOnly(obj["moodOnly"] as? Bool ?? false)
                connected=true
                sessionVerified=true
                needsReconnect=false
                storeSecret(pairingId,for:"watch_pairing_id")
                pairingActive=false
                WatchPhoneLink.shared.linked()
                pairingCode="";pairingSecret=""
                message="Watch connected to your MoodPals account."
                // The root view owns refreshing after the pairing screen disappears.
                // Refreshing here inherits cancellation from the pairing polling task.
                let remaining=3.0-Date().timeIntervalSince(started)
                if remaining>0 {try? await Task.sleep(for:.seconds(remaining))}
                pairingConnecting=false
            }
        }catch{
            pairingConnecting=false
            message="Pairing still pending: \(error.localizedDescription)"
        }
    }

    // Concurrent renewals would spend the same rotating refresh token twice.
    private var renewing: Task<Void, Error>?

    private func renewIfNeeded() async throws {
        if let renewing { return try await renewing.value }
        let task = Task { try await self.renewSession() }
        renewing = task
        defer { renewing = nil }
        try await task.value
    }

    private func renewSession() async throws {
        guard !refreshToken.isEmpty else { throw SyncError.notSignedIn }
        let payload = try JSONSerialization.data(withJSONObject:["refresh_token":refreshToken])
        let response = try await request("/auth/v1/token?grant_type=refresh_token",method:"POST",body:payload,authenticated:false)
        try loadSession(response)
    }

    private func loadSession(_ data: Data) throws {
        guard let json = try JSONSerialization.jsonObject(with:data) as? [String:Any],
              let access = json["access_token"] as? String,
              let refresh = json["refresh_token"] as? String,
              let user = json["user"] as? [String:Any],
              let id = user["id"] as? String else { throw SyncError.badResponse }
        if id != userId {
            // Upload memory belongs to the previous account (e.g. re-linked after its session expired).
            UserDefaults.standard.removeObject(forKey: Self.uploadedReadingsKey)
            UserDefaults.standard.removeObject(forKey: HealthStressMonitor.sleepCheckedKey)
        }
        accessToken = access; refreshToken = refresh; userId = id
        storeSecret(access,for:"watch_access")
        storeSecret(refresh,for:"watch_refresh")
        storeSecret(id,for:"watch_user")
    }

    /// Calls a Postgres RPC as the signed-in user, renewing the session once if the access token expired.
    var accountId: String { userId }

    /// Authenticated PostgREST call for the own-account watch, renewing once on 401.
    func restRequest(_ path: String, method: String, body: Data? = nil, headers: [String: String] = [:]) async throws -> Data {
        guard !moodOnly, connected, !userId.isEmpty else { throw URLError(.userAuthenticationRequired) }
        do { return try await request(path, method: method, body: body, extraHeaders: headers, timeout: 8) }
        catch SyncError.server(401, _, _) {
            try await renewIfNeeded()
            return try await request(path, method: method, body: body, extraHeaders: headers, timeout: 8)
        }
    }

    func rpc(_ name: String, _ params: [String: Any]) async throws -> Data {
        guard connected, !refreshToken.isEmpty else { throw SyncError.notSignedIn }
        let body = try JSONSerialization.data(withJSONObject: params)
        let path = "/rest/v1/rpc/\(name)"
        // Short timeout so a stalled request can't hold up the 10 s Circle poll.
        do { return try await request(path, method: "POST", body: body, timeout: 15) }
        catch SyncError.server(401, _, _) {
            try await renewIfNeeded()
            return try await request(path, method: "POST", body: body, timeout: 15)
        }
    }

    private func request(_ path: String,method: String,body: Data? = nil,authenticated: Bool = true,extraHeaders:[String:String] = [:],timeout: TimeInterval? = nil) async throws -> Data {
        guard let url = URL(string: path,relativeTo:base) else { throw SyncError.badResponse }
        var req = URLRequest(url:url)
        if let timeout { req.timeoutInterval = timeout }
        req.httpMethod = method
        req.setValue(publishableKey,forHTTPHeaderField:"apikey")
        req.setValue("application/json",forHTTPHeaderField:"Content-Type")
        if authenticated {
            guard !accessToken.isEmpty else { throw SyncError.notSignedIn }
            req.setValue("Bearer \(accessToken)",forHTTPHeaderField:"Authorization")
        }
        for (name,value) in extraHeaders { req.setValue(value,forHTTPHeaderField:name) }
        req.httpBody = body
        let (data,response) = try await URLSession.shared.data(for:req)
        guard let http = response as? HTTPURLResponse,(200...299).contains(http.statusCode) else {
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            let detail = String(data:data,encoding:.utf8) ?? ""
            NSLog("[WatchSync] HTTP %ld %@ %@: %@", status, method, path.components(separatedBy:"?")[0], String(detail.prefix(350)))
            throw SyncError.server(status, path.components(separatedBy:"?")[0], String(detail.prefix(120)))
        }
        return data
    }

    private func secret(_ key:String) -> String? {
        let query:[String:Any] = [kSecClass as String:kSecClassGenericPassword,kSecAttrAccount as String:key,kSecReturnData as String:true,kSecMatchLimit as String:kSecMatchLimitOne]
        var result:CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary,&result) == errSecSuccess,
              let data = result as? Data else { return nil }
        return String(data:data,encoding:.utf8)
    }

    /// Keychain writes go through securityd and can stall for seconds, which blocks the main thread past watchOS's watchdog.
    private static let keychainQueue = DispatchQueue(label: "com.superdotspals.watch.keychain", qos: .utility)

    private func storeSecret(_ value:String?,for key:String) {
        Self.keychainQueue.async {
            let query:[String:Any] = [kSecClass as String:kSecClassGenericPassword,kSecAttrAccount as String:key]
            SecItemDelete(query as CFDictionary)
            if let value,let data=value.data(using:.utf8) {
                var add=query
                add[kSecValueData as String]=data
                add[kSecAttrAccessible as String]=kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
                SecItemAdd(add as CFDictionary,nil)
            }
        }
    }

    enum SyncError:LocalizedError {
        case notSignedIn,badResponse,server(Int,String,String)
        var errorDescription:String? {
            switch self {
            case .notSignedIn: return "Please sign in on the watch."
            case .badResponse: return "Unexpected response."
            case .server(let status,let path,let detail): return "\(path) HTTP \(status): \(detail)"
            }
        }
    }
}

struct WatchSyncView: View {
 @ObservedObject var sync:WatchThemeSync
 @EnvironmentObject var store:WatchStore
 @Environment(\.dismiss) private var dismiss
 private var spacedCode:String {
  let c=sync.pairingCode
  return c.count==6 ? String(c.prefix(3))+" "+String(c.suffix(3)) : c
 }
 var body:some View {
  ScrollView {
   VStack(spacing:12) {
    if sync.pairingConnecting {
     ProgressView().controlSize(.small).tint(.purple)
     Text("Connecting…").font(.caption).multilineTextAlignment(.center)
    } else if sync.connected && !sync.pairingActive {
     Image(systemName:sync.needsReconnect ? "exclamationmark.triangle.fill" : "checkmark.circle.fill")
       .font(.largeTitle).foregroundStyle(sync.needsReconnect ? .orange : .green)
     Text(L(sync.needsReconnect ? "Session expired" : (sync.sessionVerified ? "Account verified" : "Account saved · checking"))).font(.headline)
     Text(sync.message).font(.caption2).multilineTextAlignment(.center)
     if sync.needsReconnect {
       Button("Reconnect iPhone") {Task {await sync.startPairing()}}
        .buttonStyle(DuoButtonStyle(color: Color(red:0.47,green:0.38,blue:0.91)))
     } else {
       Button("Continue") {dismiss()}.buttonStyle(DuoButtonStyle())
       Button("Sync again") {Task {await sync.refresh(store:store)}}.disabled(sync.busy)
     }
     Button("Disconnect",role:.destructive){sync.signOut()}
    } else {
     Text("Link with iPhone").font(.headline)
     Text("Open MoodPals on your iPhone and this watch links automatically. Using it as a guest? Create a free account there first.")
       .font(.system(size:11)).multilineTextAlignment(.center)
     if sync.pairingActive && !sync.pairingCode.isEmpty {
      Text(spacedCode)
        .font(.system(size:30,weight:.bold,design:.rounded)).monospacedDigit()
        .accessibilityLabel("Link code "+sync.pairingCode.map(String.init).joined(separator:" "))
      Text("Or on your iPhone: MoodPals → Settings → Connected Devices → enter this code")
        .font(.system(size:10)).foregroundStyle(.secondary).multilineTextAlignment(.center)
      Text("Code expires in 5 minutes").font(.system(size:10)).foregroundStyle(.secondary)
      Button("New code"){Task {await sync.startPairing()}}
     } else if !sync.pairingActive {
      Button("Show link code"){Task {await sync.startPairing()}}
     }
     if !sync.pairingActive { Text(sync.message).font(.caption2).multilineTextAlignment(.center) }
    }
    if sync.busy {ProgressView()}
   }
  }.navigationTitle("Pair Watch")
   .task(id: sync.pairingActive) {
    if (!sync.connected || sync.needsReconnect) && !sync.pairingActive {await sync.startPairing()}
    while !Task.isCancelled && sync.pairingActive {
     await sync.pollPairing(store:store)
     try? await Task.sleep(for:.seconds(3))
    }
   }
 }
}
