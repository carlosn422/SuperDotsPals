import ExpoModulesCore
import WatchConnectivity

public class WatchLinkModule: Module {
  public func definition() -> ModuleDefinition {
    Name("WatchLink")
    Events("onPairingRequest", "onWatchStatus")

    OnCreate {
      WatchLinkSession.shared.onPairing = { [weak self] pairing in
        self?.sendEvent("onPairingRequest", pairing)
      }
      WatchLinkSession.shared.onStatus = { [weak self] status in
        self?.sendEvent("onWatchStatus", status)
      }
      WatchLinkSession.shared.activate()
    }

    Function("getPendingPairing") { () -> [String: String]? in
      WatchLinkSession.shared.pendingPairing()
    }

    Function("getWatchStatus") { () -> [String: Bool] in
      WatchLinkSession.shared.status()
    }

    /// Sends the account's latest saved mood to the watch so its complication can refresh without opening the app.
    /// `healthAt` (seconds, 0 for none) is when the Apple Health refresh on Today ended the hold on that mood.
    Function("sendMood") { (mood: String, at: Double, user: String, healthAt: Double?) -> Bool in
      var payload: [String: Any] = ["mood": mood, "at": at, "user": user]
      if let healthAt, healthAt > 0 { payload["healthAt"] = healthAt }
      return WatchLinkSession.shared.sendMood(payload)
    }

    Function("setLanguage") { (lang: String) in
      WatchLinkSession.shared.setLanguage(lang)
    }

    /// Asks the MoodPals watch app to start linking; it answers with its pairing request.
    Function("requestPairing") { () -> Bool in
      WatchLinkSession.shared.requestPairing()
    }
  }
}

/// The watch app shares its one-time pairing code (id + secret) through WatchConnectivity.
final class WatchLinkSession: NSObject, WCSessionDelegate {
  static let shared = WatchLinkSession()
  var onPairing: (([String: String]) -> Void)?
  /// Fires when activation completes or the paired watch, app install or reachability changes.
  var onStatus: (([String: Bool]) -> Void)?
  /// Latest mood waiting for the session to activate.
  private var pendingMood: [String: Any]?
  /// Latest Screen Break state waiting for the session to activate.
  private var pendingScreenBreak: [String: Any]?
  private var pendingLanguage: String?
  /// Last mood and Screen Break state sent, replayed live when the watch app opens.
  private var lastMood: [String: Any]?
  private var lastScreenBreak: [String: Any]?

  func activate() {
    guard WCSession.isSupported() else { return }
    let session = WCSession.default
    if session.delegate == nil { session.delegate = self }
    if session.activationState != .activated { session.activate() }
  }

  func pendingPairing() -> [String: String]? {
    guard WCSession.isSupported(), WCSession.default.activationState == .activated else { return nil }
    return Self.pairing(from: WCSession.default.receivedApplicationContext)
  }

  func status() -> [String: Bool] {
    guard WCSession.isSupported() else {
      return ["supported": false, "activated": false, "paired": false, "installed": false, "reachable": false]
    }
    guard WCSession.default.activationState == .activated else {
      return ["supported": true, "activated": false, "paired": false, "installed": false, "reachable": false]
    }
    let session = WCSession.default
    return ["supported": true, "activated": true, "paired": session.isPaired, "installed": session.isWatchAppInstalled, "reachable": session.isReachable]
  }

  private func statusChanged() {
    let current = status()
    DispatchQueue.main.async { self.onStatus?(current) }
  }

  func requestPairing() -> Bool {
    guard WCSession.isSupported() else { return false }
    let session = WCSession.default
    guard session.activationState == .activated, session.isPaired, session.isWatchAppInstalled else { return false }
    let request: [String: Any] = ["requestPairing": Date().timeIntervalSince1970]
    try? session.updateApplicationContext(request)
    if session.isReachable { session.sendMessage(request, replyHandler: nil, errorHandler: nil) }
    return true
  }

  /// Latest mood as application context (kept until the watch app next runs, and newer replaces older),
  /// plus an immediate message when the watch app is reachable, or a complication transfer that can wake
  /// the watch app in the background while a MoodPals complication is on the face. The watch ignores
  /// anything older than the mood it already has.
  func sendMood(_ mood: [String: Any]) -> Bool {
    guard WCSession.isSupported() else { return false }
    let session = WCSession.default
    guard session.activationState == .activated else {
      pendingMood = mood
      activate()
      return false
    }
    pendingMood = nil
    lastMood = mood
    guard session.isPaired, session.isWatchAppInstalled else { return false }
    let payload: [String: Any] = ["moodSync": mood]
    var context = session.applicationContext
    // Keep a pairing request in the shared context only while it can still be answered.
    if let at = context["requestPairing"] as? Double, Date().timeIntervalSince1970 - at > 300 { context["requestPairing"] = nil }
    context["moodSync"] = mood
    try? session.updateApplicationContext(context)
    if session.isReachable {
      session.sendMessage(payload, replyHandler: nil, errorHandler: nil)
    } else if session.isComplicationEnabled && session.remainingComplicationUserInfoTransfers > 0 {
      session.transferCurrentComplicationUserInfo(payload)
    } else {
      session.outstandingUserInfoTransfers.filter { $0.userInfo["moodSync"] != nil }.forEach { $0.cancel() }
      session.transferUserInfo(payload)
    }
    return true
  }

  /// The MoodPals language ("en"/"es") for the Watch app; it applies it the next time it opens.
  func setLanguage(_ lang: String) {
    guard WCSession.isSupported() else { return }
    let session = WCSession.default
    guard session.activationState == .activated else {
      pendingLanguage = lang
      activate()
      return
    }
    guard session.isPaired, session.isWatchAppInstalled else { pendingLanguage = lang; return }
    pendingLanguage = nil
    var context = session.applicationContext
    guard context["lang"] as? String != lang else { return }
    context["lang"] = lang
    try? session.updateApplicationContext(context)
    if session.isReachable { session.sendMessage(["lang": lang], replyHandler: nil, errorHandler: nil) }
  }

  /// Screen Break state for the parent's Watch: application context (latest wins, read on next launch),
  /// a live message while the Watch app is open, otherwise a background transfer that lets the Watch
  /// schedule its own five-minute reminder.
  func pushScreenBreak(_ state: [String: Any]) {
    guard WCSession.isSupported() else { return }
    let session = WCSession.default
    guard session.activationState == .activated else {
      pendingScreenBreak = state
      activate()
      return
    }
    pendingScreenBreak = nil
    lastScreenBreak = state
    guard session.isPaired, session.isWatchAppInstalled else { return }
    var context = session.applicationContext
    context["screenBreak"] = state
    try? session.updateApplicationContext(context)
    if session.isReachable {
      session.sendMessage(["screenBreak": state], replyHandler: nil, errorHandler: nil)
    } else {
      session.outstandingUserInfoTransfers.filter { $0.userInfo["screenBreak"] != nil }.forEach { $0.cancel() }
      session.transferUserInfo(["screenBreak": state])
    }
  }

  private static func pairing(from payload: [String: Any]) -> [String: String]? {
    guard let id = payload["pairId"] as? String, let secret = payload["pairSecret"] as? String else { return nil }
    return ["id": id, "secret": secret]
  }

  private func deliver(_ payload: [String: Any]) {
    guard let pairing = Self.pairing(from: payload) else { return }
    DispatchQueue.main.async { self.onPairing?(pairing) }
  }

  func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
    if activationState == .activated {
      deliver(session.receivedApplicationContext)
      DispatchQueue.main.async {
        if let mood = self.pendingMood { _ = self.sendMood(mood) }
        if let state = self.pendingScreenBreak { self.pushScreenBreak(state) }
        if let lang = self.pendingLanguage { self.setLanguage(lang) }
      }
    }
    statusChanged()
  }
  func sessionWatchStateDidChange(_ session: WCSession) {
    DispatchQueue.main.async { if let lang = self.pendingLanguage { self.setLanguage(lang) } }
    statusChanged()
  }
  func sessionReachabilityDidChange(_ session: WCSession) {
    statusChanged()
    guard session.isReachable else { return }
    DispatchQueue.main.async {
      if let mood = self.lastMood { session.sendMessage(["moodSync": mood], replyHandler: nil, errorHandler: nil) }
      if let state = self.lastScreenBreak { session.sendMessage(["screenBreak": state], replyHandler: nil, errorHandler: nil) }
    }
  }
  func sessionDidBecomeInactive(_ session: WCSession) {}
  func sessionDidDeactivate(_ session: WCSession) { session.activate() }
  func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) { deliver(applicationContext) }
  func session(_ session: WCSession, didReceiveMessage message: [String: Any]) { deliver(message) }
  /// Screen Break commands from the parent's Watch. The reply is the confirmation the Watch waits for;
  /// iOS launches MoodPals in the background to answer when it isn't running.
  func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
    if let command = message["screenBreakCommand"] as? [String: Any] {
      replyHandler(["screenBreakReply": ScreenBreakEngine.shared.handle(command)])
      return
    }
    deliver(message)
    replyHandler([:])
  }
}
