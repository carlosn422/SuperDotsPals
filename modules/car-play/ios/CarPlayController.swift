import CarPlay
import Expo
import React
import UIKit

/// Owns the CarPlay templates. The call itself runs in JavaScript (the same VoiceFriend call as the
/// iPhone app) inside a headless "carplay" React Native surface that lives while CarPlay is connected.
@MainActor
final class CarPlayController: NSObject {
  static let shared = CarPlayController()
  weak var module: CarPlayModule?
  /// Read from the JS thread.
  nonisolated(unsafe) static var isConnected = false

  private static let callStates = ["connecting", "listening", "speaking", "saving", "ended"]

  private var interface: CPInterfaceController?
  private var host: UIView?
  private var root: CPListTemplate?
  private var config: [String: Any] = [:]
  private var photos: [String: UIImage] = [:]
  private var voice: CPVoiceControlTemplate?
  private var closing: DispatchWorkItem?
  /// Set while a call is on. The root list then shows only the call status and Hang up.
  private var phase: String?
  private var muted = false
  /// After a call ends, ignore late call updates until Talk is tapped again.
  private var awaitingStart = true

  // MARK: Scene

  func connect(_ interfaceController: CPInterfaceController) {
    interface = interfaceController
    interfaceController.delegate = self
    Self.isConnected = true
    replaceRoot()
    startHost()
  }

  private func replaceRoot() {
    let list = CPListTemplate(title: "MoodPals", sections: sections())
    if #available(iOS 26.4, *), phase == nil { list.listHeader = talkHeader() }
    root = list
    interface?.setRootTemplate(list, animated: false, completion: { _, _ in })
  }

  func disconnect() {
    Self.isConnected = false
    closing?.cancel()
    voice = nil
    phase = nil
    root = nil
    interface = nil
    // Releasing the surface unmounts the JS host, which hangs up and records the call.
    host = nil
  }

  private func startHost() {
    guard host == nil,
      let provider = UIApplication.shared.delegate as? ExpoReactNativeFactoryProvider,
      let factory = provider.reactNativeFactory
    else { return }
    let view = factory.rootViewFactory.view(withModuleName: "carplay")
    view.frame = CGRect(x: 0, y: 0, width: 1, height: 1)
    host = view
  }

  private func emit(_ body: [String: Any]) {
    module?.emit(body)
  }

  // MARK: Config from JS (strings, pals, selected pal and language)

  private func text(_ key: String) -> String {
    (config["strings"] as? [String: String])?[key] ?? ""
  }
  private var pals: [[String: Any]] { config["pals"] as? [[String: Any]] ?? [] }
  private var langs: [[String: Any]] { config["langs"] as? [[String: Any]] ?? [] }
  private var palId: String { config["palId"] as? String ?? "" }
  private var lang: String { config["lang"] as? String ?? "" }

  func update(config next: [String: Any]) {
    config = next
    loadPhotos()
    refreshRoot()
  }

  private func refreshRoot() {
    root?.updateSections(sections())
    if #available(iOS 26.4, *) { root?.listHeader = phase == nil ? talkHeader() : nil }
  }

  private func loadPhotos() {
    for pal in pals {
      guard let id = pal["id"] as? String, photos[id] == nil,
        let uri = pal["photo"] as? String, let url = URL(string: uri)
      else { continue }
      DispatchQueue.global(qos: .userInitiated).async { [weak self] in
        guard let data = try? Data(contentsOf: url), let image = UIImage(data: data) else { return }
        let small = Self.round(image, size: 120)
        DispatchQueue.main.async {
          guard let self else { return }
          self.photos[id] = small
          self.root?.updateSections(self.sections())
        }
      }
    }
  }

  nonisolated private static func round(_ image: UIImage, size: CGFloat) -> UIImage {
    let rect = CGRect(x: 0, y: 0, width: size, height: size)
    return UIGraphicsImageRenderer(size: rect.size).image { _ in
      UIBezierPath(ovalIn: rect).addClip()
      let scale = max(size / image.size.width, size / image.size.height)
      let w = image.size.width * scale, h = image.size.height * scale
      image.draw(in: CGRect(x: (size - w) / 2, y: (size - h) / 2, width: w, height: h))
    }
  }

  // MARK: Templates

  private func sections() -> [CPListSection] {
    guard !text("talk").isEmpty else { return [] }
    if let phase { return callSections(phase) }
    let pal = pals.first { $0["id"] as? String == palId }
    let palName = [pal?["name"], pal?["detail"]].compactMap { $0 as? String }.joined(separator: " • ")
    let langName = langs.first { $0["id"] as? String == lang }?["label"] as? String

    let voiceItem = CPListItem(
      text: text("voice"), detailText: palName, image: Self.barsIcon, accessoryImage: nil,
      accessoryType: .disclosureIndicator)
    voiceItem.handler = { [weak self] _, done in
      self?.pushPicker(
        title: self?.text("voice") ?? "", options: self?.pals ?? [], selected: self?.palId,
        event: "pal")
      done()
    }
    let langItem = CPListItem(
      text: text("language"), detailText: langName, image: UIImage(systemName: "globe"),
      accessoryImage: nil, accessoryType: .disclosureIndicator)
    langItem.handler = { [weak self] _, done in
      self?.pushPicker(
        title: self?.text("language") ?? "", options: self?.langs ?? [], selected: self?.lang,
        event: "lang")
      done()
    }
    let settings = CPListSection(items: [voiceItem, langItem])
    if #available(iOS 26.4, *) { return [settings] }
    // Before iOS 26.4 there is no list header, so Talk is the first row.
    let talk = CPListItem(text: text("talk"), detailText: text("ready"), image: Self.orbStill)
    talk.handler = { [weak self] _, done in
      self?.startCall()
      done()
    }
    return [CPListSection(items: [talk]), settings]
  }

  @available(iOS 26.4, *)
  private func talkHeader() -> CPListTemplateDetailsHeader? {
    guard !text("talk").isEmpty else { return nil }
    let config = UIImage.SymbolConfiguration(pointSize: 20, weight: .semibold)
    let talk = CPButton(image: UIImage(systemName: "mic.fill", withConfiguration: config) ?? UIImage()) {
      [weak self] _ in self?.startCall()
    }
    talk.title = text("talk")
    return CPListTemplateDetailsHeader(
      thumbnail: CPThumbnailImage(image: Self.orbStill), title: text("talk"), subtitle: text("ready"),
      actionButtons: [talk])
  }

  private func callSections(_ phase: String) -> [CPListSection] {
    let status = CPListItem(text: text(phase), detailText: nil, image: Self.waveStill)
    status.handler = { [weak self] _, done in
      self?.presentVoice(phase)
      done()
    }
    let hangUp = CPListItem(text: text("end"), detailText: nil, image: Self.hangUpIcon)
    hangUp.handler = { [weak self] _, done in
      self?.emit(["type": "end"])
      done()
    }
    return [CPListSection(items: [status]), CPListSection(items: [hangUp])]
  }

  private func pushPicker(title: String, options: [[String: Any]], selected: String?, event: String) {
    let items = options.map { option -> CPListItem in
      let id = option["id"] as? String ?? ""
      let item = CPListItem(
        text: (option["name"] ?? option["label"]) as? String ?? id,
        detailText: option["detail"] as? String, image: photos[id])
      if id == selected { item.setAccessoryImage(UIImage(systemName: "checkmark")) }
      item.handler = { [weak self] _, done in
        self?.emit(["type": event, "id": id])
        self?.interface?.popTemplate(animated: true, completion: { _, _ in })
        done()
      }
      return item
    }
    interface?.pushTemplate(
      CPListTemplate(title: title, sections: [CPListSection(items: items)]), animated: true,
      completion: { _, _ in })
  }

  private func voiceTemplate() -> CPVoiceControlTemplate {
    // Each phase has a muted twin, because CarPlay only redraws buttons when the state changes.
    let variants = Self.callStates.flatMap { id in id == "ended" ? [(id, false)] : [(id, false), (id, true)] }
    let states = variants.map { id, mutedVariant -> CPVoiceControlState in
      let image: UIImage
      switch id {
      case "connecting", "speaking": image = Self.orbTalking
      case "listening": image = Self.orbListening
      default: image = Self.orbStill
      }
      let state = CPVoiceControlState(
        identifier: Self.stateId(id, muted: mutedVariant), titleVariants: [text(id)], image: image,
        repeats: image.images != nil)
      if #available(iOS 26.4, *) { state.actionButtons = callButtons(id, muted: mutedVariant) }
      return state
    }
    return CPVoiceControlTemplate(voiceControlStates: states)
  }

  private static func stateId(_ id: String, muted: Bool) -> String {
    muted && id != "ended" ? id + ".muted" : id
  }

  private func show(_ id: String) {
    voice?.activateVoiceControlState(withIdentifier: Self.stateId(id, muted: muted))
  }

  /// Only Mute and Hang up, like the iPhone call bar. Nothing to press once the call has ended.
  @available(iOS 26.4, *)
  private func callButtons(_ state: String, muted: Bool) -> [CPButton] {
    guard state != "ended" else { return [] }
    let config = UIImage.SymbolConfiguration(pointSize: 20, weight: .semibold)
    let mic = UIImage(systemName: muted ? "mic.slash.fill" : "mic.fill", withConfiguration: config)
    let mute = CPButton(image: mic ?? UIImage()) { [weak self] _ in self?.toggleMute() }
    mute.title = text(muted ? "unmute" : "mute")
    let end = CPButton(image: Self.hangUpIcon) { [weak self] _ in self?.hangUp() }
    end.title = text("end")
    return [mute, end]
  }

  private func startCall() {
    awaitingStart = false
    emit(["type": "start"])
  }

  private func toggleMute() {
    muted.toggle()
    emit(["type": "mute", "on": muted])
    if let phase { show(phase) }
  }

  /// Shows "Call ended" right away so the button never looks stuck while JS hangs up.
  private func hangUp() {
    update(phase: "ended", message: nil)
    emit(["type": "end"])
  }

  // MARK: Sound bars (same heights, color and timing as ConnectingWave in VoiceFriend.tsx)

  private static let waveHeights: [CGFloat] = [0.45, 0.7, 1, 0.8, 0.55, 0.9, 0.6]
  private static let waveColor = UIColor(red: 0x3A / 255, green: 0xA9 / 255, blue: 0xA1 / 255, alpha: 1)

  private static func waveFrame(_ scales: [CGFloat]) -> UIImage {
    let size = CGSize(width: 132, height: 96)
    return UIGraphicsImageRenderer(size: size).image { _ in
      for (i, h) in waveHeights.enumerated() {
        let height = 88 * h * scales[i]
        let rect = CGRect(
          x: CGFloat(i) * 20, y: (size.height - height) / 2, width: 12, height: height)
        waveColor.withAlphaComponent(0.55 + 0.45 * h).setFill()
        UIBezierPath(roundedRect: rect, cornerRadius: 6).fill()
      }
    }
  }

  private static let waveStill = waveFrame(waveHeights.map { _ in 1 })

  /// The sound bars inside a soft round badge, for Talk and the call screen.
  private static func orbFrame(_ scales: [CGFloat]) -> UIImage {
    let side: CGFloat = 150
    let size = CGSize(width: side, height: side)
    return UIGraphicsImageRenderer(size: size).image { ctx in
      let circle = CGRect(origin: .zero, size: size).insetBy(dx: 3, dy: 3)
      let path = UIBezierPath(ovalIn: circle)
      ctx.cgContext.saveGState()
      path.addClip()
      let colors = [UIColor.white.cgColor, UIColor(red: 0xDD / 255, green: 0xF5 / 255, blue: 0xEA / 255, alpha: 1).cgColor]
      if let gradient = CGGradient(
        colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: colors as CFArray, locations: [0, 1])
      {
        ctx.cgContext.drawRadialGradient(
          gradient, startCenter: CGPoint(x: side * 0.4, y: side * 0.35), startRadius: 0,
          endCenter: CGPoint(x: side / 2, y: side / 2), endRadius: side / 2, options: .drawsAfterEndLocation)
      }
      ctx.cgContext.restoreGState()
      waveColor.withAlphaComponent(0.25).setStroke()
      path.lineWidth = 2
      path.stroke()
      let barWidth: CGFloat = 8, gap: CGFloat = 5, maxHeight: CGFloat = 58
      let total = CGFloat(waveHeights.count) * barWidth + CGFloat(waveHeights.count - 1) * gap
      for (i, h) in waveHeights.enumerated() {
        let height = maxHeight * h * scales[i]
        let rect = CGRect(
          x: (side - total) / 2 + CGFloat(i) * (barWidth + gap), y: (side - height) / 2,
          width: barWidth, height: height)
        waveColor.withAlphaComponent(0.55 + 0.45 * h).setFill()
        UIBezierPath(roundedRect: rect, cornerRadius: barWidth / 2).fill()
      }
    }
  }

  private static let orbStill = orbFrame(waveHeights.map { _ in 1 })

  /// Same rise-and-fall as the iPhone call while ringing and while the pal talks.
  private static let orbTalking: UIImage = {
    let frames = waveScales.map { orbFrame($0) }
    return UIImage.animatedImage(with: frames, duration: 1.5) ?? orbStill
  }()

  /// A slow, gentle breathe while it listens.
  private static let orbListening: UIImage = {
    let count = 24
    let frames = (0..<count).map { f -> UIImage in
      let s = 0.85 + 0.15 * CGFloat(0.5 * (1 - cos(2 * Double.pi * Double(f) / Double(count))))
      return orbFrame(waveHeights.map { _ in s })
    }
    return UIImage.animatedImage(with: frames, duration: 2.4) ?? orbStill
  }()

  private static let barsIcon: UIImage = {
    let size = CGSize(width: 44, height: 44)
    return UIGraphicsImageRenderer(size: size).image { _ in
      waveStill.draw(in: CGRect(x: 2, y: 7, width: 40, height: 29))
    }
  }()

  /// Drawn as a bitmap so CarPlay keeps the red instead of tinting a symbol.
  private static let hangUpIcon: UIImage = {
    let size = CGSize(width: 44, height: 44)
    return UIGraphicsImageRenderer(size: size).image { _ in
      UIColor.systemRed.setFill()
      UIBezierPath(ovalIn: CGRect(origin: .zero, size: size)).fill()
      let config = UIImage.SymbolConfiguration(pointSize: 18, weight: .bold)
      if let glyph = UIImage(systemName: "phone.down.fill", withConfiguration: config)?
        .withTintColor(.white, renderingMode: .alwaysOriginal)
      {
        glyph.draw(
          at: CGPoint(x: (size.width - glyph.size.width) / 2, y: (size.height - glyph.size.height) / 2))
      }
    }
  }()

  /// Each bar rises and falls over 840 ms, 110 ms after the one before; the loop is 1.5 s.
  private static let waveScales: [[CGFloat]] = (0..<30).map { f in
    let t = Double(f) * 1500 / 30
    return waveHeights.indices.map { i -> CGFloat in
      let local = t - Double(i) * 110
      guard local >= 0, local < 840 else { return 0.3 }
      let x = local < 420 ? local / 420 : (840 - local) / 420
      return 0.3 + 0.7 * CGFloat(0.5 * (1 - cos(Double.pi * x)))
    }
  }

  // MARK: Call state from JS

  func update(phase next: String, message: String?) {
    guard let interface else { return }
    switch next {
    case "connecting", "listening", "speaking", "saving":
      if phase == nil {
        guard !awaitingStart else { return }
        closing?.cancel()
        muted = false
        if voice == nil, interface.templates.count > 1 {
          // Close Voice or Language if open, so settings can't change during the call.
          interface.popToRootTemplate(animated: false) { _, _ in }
        }
        setPhase(next)
        if voice == nil { presentVoice(next) } else { show(next) }
      } else {
        setPhase(next)
        show(next)
      }
    case "ended":
      awaitingStart = true
      guard phase != nil else { return }
      // Home is ready underneath, so nothing from the call shows once "Call ended" closes.
      setPhase(nil)
      show("ended")
      let work = DispatchWorkItem { [weak self] in self?.closeVoice(then: nil) }
      closing = work
      DispatchQueue.main.asyncAfter(deadline: .now() + 1.2, execute: work)
    case "error":
      awaitingStart = true
      closing?.cancel()
      setPhase(nil)
      closeVoice { [weak self] in self?.alert(message ?? "") }
    default:
      closing?.cancel()
      setPhase(nil)
      closeVoice(then: nil)
    }
  }

  private func setPhase(_ next: String?) {
    phase = next
    refreshRoot()
  }

  /// The Siri-style screen needs a Hang up button, which CarPlay only allows from iOS 26.4.
  /// Without it, the root list (status + Hang up) is the call screen.
  private func presentVoice(_ state: String) {
    guard #available(iOS 26.4, *), voice == nil, let interface else { return }
    let template = voiceTemplate()
    voice = template
    interface.presentTemplate(template, animated: true) { _, _ in
      template.activateVoiceControlState(withIdentifier: Self.stateId(state, muted: self.muted))
    }
  }

  private func closeVoice(then next: (() -> Void)?) {
    guard voice != nil, let interface else {
      next?()
      return
    }
    voice = nil
    interface.dismissTemplate(animated: true) { [weak self] _, _ in
      // Home's header comes back squashed if it changed while the call screen covered it.
      self?.replaceRoot()
      next?()
    }
  }

  private func alert(_ message: String) {
    guard let interface, !message.isEmpty else { return }
    let ok = CPAlertAction(title: text("ok").isEmpty ? "OK" : text("ok"), style: .cancel) { [weak self] _ in
      self?.interface?.dismissTemplate(animated: true, completion: { _, _ in })
    }
    interface.presentTemplate(
      CPAlertTemplate(titleVariants: [message], actions: [ok]), animated: true, completion: { _, _ in })
  }
}

extension CarPlayController: CPInterfaceControllerDelegate {
  /// CarPlay can close the Siri-style screen on its own (for example when leaving the app).
  /// The call keeps going on the root list, which has Hang up.
  nonisolated func templateDidDisappear(_ aTemplate: CPTemplate, animated: Bool) {
    MainActor.assumeIsolated {
      if aTemplate === voice { voice = nil }
    }
  }
}
