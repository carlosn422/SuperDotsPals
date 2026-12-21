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

  private static let callStates = [
    "connecting", "listening", "processing", "speaking", "muted", "reconnecting", "saving", "ended",
  ]

  private var interface: CPInterfaceController?
  private var host: UIView?
  private var root: CPGridTemplate?
  private var config: [String: Any] = [:]
  private var photos: [String: UIImage] = [:]
  private var voice: CPVoiceControlTemplate?
  private var muteButton: CPBarButton?
  private var closing: DispatchWorkItem?
  /// Set while a call is on. Home then shows only the call status and Hang up.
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

  /// Home: one big centered Talk orb, with Voice and Language in the top corners.
  private func replaceRoot() {
    let grid = CPGridTemplate(title: nil, gridButtons: gridButtons())
    setCorners(grid)
    root = grid
    interface?.setRootTemplate(grid, animated: false, completion: { _, _ in })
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
    // CarPlay doesn't redraw the corner buttons of a Home that's already on screen, so build it again.
    if phase == nil, voice == nil, (interface?.templates.count ?? 0) <= 1 { replaceRoot() } else { refreshRoot() }
  }

  private func refreshRoot() {
    guard let root else { return }
    root.updateGridButtons(gridButtons())
    setCorners(root)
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

  private func gridButtons() -> [CPGridButton] {
    guard !text("talk").isEmpty else { return [] }
    if let phase {
      // Only reachable if CarPlay closed the call screen on its own: reopen it or hang up.
      let status = CPGridButton(titleVariants: [text(phase)], image: Self.orbStill) { [weak self] _ in
        self?.presentVoice(phase)
      }
      let hangUp = CPGridButton(titleVariants: [text("end")], image: Self.hangUpIcon) { [weak self] _ in
        self?.emit(["type": "end"])
      }
      return [status, hangUp]
    }
    return [CPGridButton(titleVariants: [text("talk")], image: Self.orbStill) { [weak self] _ in self?.startCall() }]
  }

  /// Voice (pal name) top-left and Language top-right. Hidden during a call so they can't change.
  private func setCorners(_ grid: CPGridTemplate) {
    guard phase == nil, !text("talk").isEmpty else {
      grid.leadingNavigationBarButtons = []
      grid.trailingNavigationBarButtons = []
      return
    }
    let pal = pals.first { $0["id"] as? String == palId }
    let palName = pal?["name"] as? String ?? text("voice")
    let langName = langs.first { $0["id"] as? String == lang }?["label"] as? String ?? text("language")
    grid.leadingNavigationBarButtons = [
      CPBarButton(title: palName) { [weak self] _ in
        guard let self else { return }
        self.pushPicker(title: self.text("voice"), options: self.pals, selected: self.palId, event: "pal")
      }
    ]
    grid.trailingNavigationBarButtons = [
      CPBarButton(title: langName) { [weak self] _ in
        guard let self else { return }
        self.pushPicker(title: self.text("language"), options: self.langs, selected: self.lang, event: "lang")
      }
    ]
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
        self?.interface?.popTemplate(
          animated: true,
          completion: { _, _ in
            guard let self, self.phase == nil, self.voice == nil else { return }
            self.replaceRoot()
          })
        done()
      }
      return item
    }
    interface?.pushTemplate(
      CPListTemplate(title: title, sections: [CPListSection(items: items)]), animated: true,
      completion: { _, _ in })
  }

  /// Like ChatGPT in the car: the status on top, a full-size animated orb, End and Mute in the corners.
  private func voiceTemplate() -> CPVoiceControlTemplate {
    let processingOrb = Self.makeOrbProcessing()
    let states = Self.callStates.map { id -> CPVoiceControlState in
      let image: UIImage? =
        switch id {
        case "connecting": Self.makeOrbConnecting()
        case "listening": Self.makeOrbListening()
        case "processing", "saving": processingOrb
        case "speaking": Self.makeOrbTalking()
        case "muted": Self.orbMuted
        case "reconnecting": Self.makeOrbReconnecting()
        case "ended": nil
        default: Self.orbStill
        }
      let repeats = id != "muted" && id != "ended"
      return CPVoiceControlState(identifier: id, titleVariants: [text(id)], image: image, repeats: repeats)
    }
    let template = CPVoiceControlTemplate(voiceControlStates: states)
    if #available(iOS 26.4, *) {
      let end = CPBarButton(title: text("end")) { [weak self] _ in self?.hangUp() }
      let mute = CPBarButton(title: text(muted ? "unmute" : "mute")) { [weak self] _ in self?.toggleMute() }
      muteButton = mute
      template.leadingNavigationBarButtons = [end]
      template.trailingNavigationBarButtons = [mute]
    }
    return template
  }

  private func show(_ id: String) {
    voice?.activateVoiceControlState(withIdentifier: id)
    guard #available(iOS 26.4, *), id == "ended" else { return }
    voice?.leadingNavigationBarButtons = []
    voice?.trailingNavigationBarButtons = []
  }

  private func startCall() {
    awaitingStart = false
    emit(["type": "start"])
  }

  private func toggleMute() {
    muted.toggle()
    emit(["type": "mute", "on": muted])
    muteButton?.title = text(muted ? "unmute" : "mute")
  }

  /// Shows "Call ended" right away so the button never looks stuck while JS hangs up.
  private func hangUp() {
    update(phase: "ended", message: nil)
    emit(["type": "end"])
  }

  // MARK: Sound bars (same heights, color and timing as ConnectingWave in VoiceFriend.tsx)

  private static let waveHeights: [CGFloat] = [0.45, 0.7, 1, 0.8, 0.55, 0.9, 0.6]
  private static let waveColor = UIColor(red: 0x3A / 255, green: 0xA9 / 255, blue: 0xA1 / 255, alpha: 1)

  /// White sound bars on a high-contrast teal orb rendered at @2x (300x300 px for 150x150 pt).
  /// CarPlay template restriction: Apple's CPVoiceControlState clamps voice indicator artwork to a
  /// maximum of 150x150 pt across all vehicle displays (including large portrait screens such as the
  /// RAM 1500 Limited). We fill the entire 150pt bounds with zero wasted transparent padding and draw
  /// the luminous ring stroke inside the bounds so nothing clips in daylight or nighttime modes.
  /// Animated sequences are built per call rather than held in static storage so frames are freed on hang-up.
  private static func orbFrame(
    _ scales: [CGFloat],
    ringAlpha: CGFloat = 0.55,
    ringWidth: CGFloat = 3.5,
    topColor: UIColor = UIColor(red: 0x5C / 255, green: 0xBA / 255, blue: 0xA3 / 255, alpha: 1),
    bottomColor: UIColor = UIColor(red: 0x20 / 255, green: 0x58 / 255, blue: 0x78 / 255, alpha: 1),
    muted: Bool = false
  ) -> UIImage {
    let side: CGFloat = 150
    let size = CGSize(width: side, height: side)
    let format = UIGraphicsImageRendererFormat()
    format.scale = 2.0
    format.opaque = false
    return UIGraphicsImageRenderer(size: size, format: format).image { ctx in
      let inset = ringWidth / 2 + 1
      let orbRect = CGRect(x: inset, y: inset, width: side - inset * 2, height: side - inset * 2)
      let path = UIBezierPath(ovalIn: orbRect)
      ctx.cgContext.saveGState()
      path.addClip()
      let colors = [topColor.cgColor, bottomColor.cgColor]
      if let gradient = CGGradient(
        colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: colors as CFArray, locations: [0, 1])
      {
        ctx.cgContext.drawLinearGradient(
          gradient, start: .zero, end: CGPoint(x: side, y: side), options: [])
      }
      ctx.cgContext.restoreGState()
      // High-contrast luminous outer ring kept strictly inside the 150pt bounds.
      UIColor.white.withAlphaComponent(ringAlpha).setStroke()
      path.lineWidth = ringWidth
      path.stroke()
      if muted {
        let config = UIImage.SymbolConfiguration(pointSize: 48, weight: .bold)
        if let glyph = UIImage(systemName: "mic.slash.fill", withConfiguration: config)?
          .withTintColor(.white, renderingMode: .alwaysOriginal)
        {
          glyph.draw(
            at: CGPoint(
              x: (side - glyph.size.width) / 2, y: (side - glyph.size.height) / 2))
        }
        return
      }
      let barWidth: CGFloat = 9.5, gap: CGFloat = 6, maxHeight: CGFloat = 76
      let total = CGFloat(waveHeights.count) * barWidth + CGFloat(waveHeights.count - 1) * gap
      for (i, h) in waveHeights.enumerated() {
        let height = maxHeight * h * scales[i]
        let rect = CGRect(
          x: (side - total) / 2 + CGFloat(i) * (barWidth + gap), y: (side - height) / 2,
          width: barWidth, height: height)
        UIColor.white.withAlphaComponent(0.82 + 0.18 * h).setFill()
        UIBezierPath(roundedRect: rect, cornerRadius: barWidth / 2).fill()
      }
    }
  }

  private static let orbStill = orbFrame(waveHeights.map { _ in 1 })

  /// Slow, continuous breathing pulse while connecting so the ring never appears frozen or cut off.
  private static func makeOrbConnecting() -> UIImage {
    let count = 12
    let frames = (0..<count).map { f -> UIImage in
      let phase = CGFloat(0.5 * (1 - cos(2 * Double.pi * Double(f) / Double(count))))
      let s = 0.55 + 0.25 * phase
      return orbFrame(waveHeights.map { _ in s }, ringAlpha: 0.35 + 0.5 * phase, ringWidth: 3.5 + 1.5 * phase)
    }
    return UIImage.animatedImage(with: frames, duration: 2.0) ?? orbStill
  }

  /// Clearly visible active listening pulse with responsive outer ring.
  private static func makeOrbListening() -> UIImage {
    let count = 12
    let frames = (0..<count).map { f -> UIImage in
      let phase = CGFloat(0.5 * (1 - cos(2 * Double.pi * Double(f) / Double(count))))
      let s = 0.78 + 0.22 * phase
      return orbFrame(waveHeights.map { _ in s }, ringAlpha: 0.5 + 0.45 * phase, ringWidth: 4.0 + 1.5 * phase)
    }
    return UIImage.animatedImage(with: frames, duration: 1.6) ?? orbStill
  }

  /// Subtle continuous traveling wave while processing a response or saving.
  private static func makeOrbProcessing() -> UIImage {
    let count = 12
    let frames = (0..<count).map { f -> UIImage in
      let base = 2 * Double.pi * Double(f) / Double(count)
      let scales = waveHeights.indices.map { i -> CGFloat in
        let wave = 0.5 * (1 - cos(base - Double(i) * 0.65))
        return 0.45 + 0.45 * CGFloat(wave)
      }
      return orbFrame(scales, ringAlpha: 0.65, ringWidth: 3.5)
    }
    return UIImage.animatedImage(with: frames, duration: 1.8) ?? orbStill
  }

  /// Each bar rises and falls over 840 ms, 110 ms after the one before; the loop is 1.5 s.
  private static let waveScales: [[CGFloat]] = (0..<18).map { f in
    let t = Double(f) * 1500 / 18
    return waveHeights.indices.map { i -> CGFloat in
      let local = t - Double(i) * 110
      guard local >= 0, local < 840 else { return 0.3 }
      let x = local < 420 ? local / 420 : (840 - local) / 420
      return 0.3 + 0.7 * CGFloat(0.5 * (1 - cos(Double.pi * x)))
    }
  }
  private static func makeOrbTalking() -> UIImage {
    let frames = waveScales.map { orbFrame($0, ringAlpha: 0.85, ringWidth: 4.5) }
    return UIImage.animatedImage(with: frames, duration: 1.5) ?? orbStill
  }

  /// Static, clearly identifiable muted indicator.
  private static let orbMuted: UIImage = orbFrame(
    waveHeights.map { _ in 0.4 },
    ringAlpha: 0.4,
    ringWidth: 3.5,
    topColor: UIColor(red: 0x62 / 255, green: 0x74 / 255, blue: 0x82 / 255, alpha: 1),
    bottomColor: UIColor(red: 0x3A / 255, green: 0x48 / 255, blue: 0x54 / 255, alpha: 1),
    muted: true
  )

  /// Persistent connection feedback while reconnecting over cellular/Bluetooth.
  private static func makeOrbReconnecting() -> UIImage {
    let count = 12
    let frames = (0..<count).map { f -> UIImage in
      let phase = CGFloat(0.5 * (1 - cos(2 * Double.pi * Double(f) / Double(count))))
      return orbFrame(
        waveHeights.map { _ in 0.4 + 0.3 * phase },
        ringAlpha: 0.35 + 0.55 * phase,
        ringWidth: 4.0,
        topColor: UIColor(red: 0xE6 / 255, green: 0xA2 / 255, blue: 0x45 / 255, alpha: 1),
        bottomColor: UIColor(red: 0x8F / 255, green: 0x5B / 255, blue: 0x20 / 255, alpha: 1)
      )
    }
    return UIImage.animatedImage(with: frames, duration: 1.4) ?? orbStill
  }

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

  // MARK: Call state from JS

  func update(phase next: String, message: String?) {
    guard let interface else { return }
    switch next {
    case "connecting", "listening", "processing", "speaking", "muted", "reconnecting", "saving":
      if phase == nil {
        guard !awaitingStart else { return }
        closing?.cancel()
        muted = next == "muted"
        if voice == nil, interface.templates.count > 1 {
          // Close Voice or Language if open, so settings can't change during the call.
          interface.popToRootTemplate(animated: false) { _, _ in }
        }
        setPhase(next)
        if voice == nil { presentVoice(next) } else { show(next) }
      } else if phase != next {
        if next == "muted" {
          muted = true
        } else if next == "listening" || next == "processing" {
          muted = false
        }
        muteButton?.title = text(muted ? "unmute" : "mute")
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
  /// Without it, Home (status + Hang up) is the call screen.
  private func presentVoice(_ state: String) {
    guard #available(iOS 26.4, *), voice == nil, let interface else { return }
    let template = voiceTemplate()
    voice = template
    interface.presentTemplate(template, animated: true) { [weak self] _, _ in
      guard let self, self.voice === template else { return }
      // Activate the latest authoritative phase so fast transitions never revert to an earlier state.
      template.activateVoiceControlState(withIdentifier: self.phase ?? state)
    }
  }

  private func closeVoice(then next: (() -> Void)?) {
    guard voice != nil, let interface else {
      next?()
      return
    }
    voice = nil
    muteButton = nil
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
  /// The call keeps going on Home, which has the status and Hang up.
  nonisolated func templateDidDisappear(_ aTemplate: CPTemplate, animated: Bool) {
    MainActor.assumeIsolated {
      if aTemplate === voice { voice = nil }
    }
  }
}
