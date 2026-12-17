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

  // MARK: Scene

  func connect(_ interfaceController: CPInterfaceController) {
    interface = interfaceController
    interfaceController.delegate = self
    Self.isConnected = true
    let list = CPListTemplate(title: "MoodPals", sections: sections())
    root = list
    interfaceController.setRootTemplate(list, animated: false, completion: { _, _ in })
    startHost()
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
    root?.updateSections(sections())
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
    let palName = pals.first { $0["id"] as? String == palId }?["name"] as? String
    let langName = langs.first { $0["id"] as? String == lang }?["label"] as? String

    let talk = CPListItem(
      text: text("talk"), detailText: nil, image: photos[palId],
      accessoryImage: UIImage(systemName: "phone.fill")?.withTintColor(
        .systemGreen, renderingMode: .alwaysOriginal),
      accessoryType: .none)
    talk.handler = { [weak self] _, done in
      self?.emit(["type": "start"])
      done()
    }
    let voiceItem = CPListItem(
      text: text("voice"), detailText: palName, image: nil, accessoryImage: nil,
      accessoryType: .disclosureIndicator)
    voiceItem.handler = { [weak self] _, done in
      self?.pushPicker(
        title: self?.text("voice") ?? "", options: self?.pals ?? [], selected: self?.palId,
        event: "pal")
      done()
    }
    let langItem = CPListItem(
      text: text("language"), detailText: langName, image: nil, accessoryImage: nil,
      accessoryType: .disclosureIndicator)
    langItem.handler = { [weak self] _, done in
      self?.pushPicker(
        title: self?.text("language") ?? "", options: self?.langs ?? [], selected: self?.lang,
        event: "lang")
      done()
    }
    return [CPListSection(items: [talk]), CPListSection(items: [voiceItem, langItem])]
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
    let states = Self.callStates.map { id -> CPVoiceControlState in
      // The bars move while ringing and while the pal talks, like the iPhone call.
      let moving = id == "connecting" || id == "speaking"
      let state = CPVoiceControlState(
        identifier: id, titleVariants: [text(id)],
        image: moving ? Self.wave : Self.waveStill, repeats: moving)
      if #available(iOS 26.4, *), id != "ended", let icon = UIImage(systemName: "phone.down.fill") {
        let end = CPButton(image: icon) { [weak self] _ in self?.emit(["type": "end"]) }
        end.title = text("end")
        state.actionButtons = [end]
      }
      return state
    }
    return CPVoiceControlTemplate(voiceControlStates: states)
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
  private static let wave: UIImage = {
    let count = 30
    let frames = (0..<count).map { f -> UIImage in
      let t = Double(f) * 1500 / Double(count)
      let scales = waveHeights.indices.map { i -> CGFloat in
        let local = t - Double(i) * 110
        guard local >= 0, local < 840 else { return 0.3 }
        let x = local < 420 ? local / 420 : (840 - local) / 420
        return 0.3 + 0.7 * CGFloat(0.5 * (1 - cos(Double.pi * x)))
      }
      return waveFrame(scales)
    }
    return UIImage.animatedImage(with: frames, duration: 1.5) ?? waveStill
  }()

  // MARK: Call state from JS

  func update(phase next: String, message: String?) {
    guard let interface else { return }
    closing?.cancel()
    switch next {
    case "connecting", "listening", "speaking", "saving":
      let starting = phase == nil
      setPhase(next)
      if starting {
        // Close Voice or Language if open, so settings can't change during the call.
        if interface.templates.count > 1 {
          interface.popToRootTemplate(animated: false) { _, _ in }
        }
        presentVoice(next)
      } else {
        voice?.activateVoiceControlState(withIdentifier: next)
      }
    case "ended":
      guard phase != nil else { return }
      setPhase("ended")
      voice?.activateVoiceControlState(withIdentifier: "ended")
      let work = DispatchWorkItem { [weak self] in
        self?.setPhase(nil)
        self?.closeVoice(then: nil)
      }
      closing = work
      DispatchQueue.main.asyncAfter(deadline: .now() + 1.5, execute: work)
    case "error":
      setPhase(nil)
      closeVoice { [weak self] in self?.alert(message ?? "") }
    default:
      setPhase(nil)
      closeVoice(then: nil)
    }
  }

  private func setPhase(_ next: String?) {
    phase = next
    root?.updateSections(sections())
  }

  /// The Siri-style screen needs a Hang up button, which CarPlay only allows from iOS 26.4.
  /// Without it, the root list (status + Hang up) is the call screen.
  private func presentVoice(_ state: String) {
    guard #available(iOS 26.4, *), voice == nil, let interface else { return }
    let template = voiceTemplate()
    voice = template
    interface.presentTemplate(template, animated: true) { _, _ in
      template.activateVoiceControlState(withIdentifier: state)
    }
  }

  private func closeVoice(then next: (() -> Void)?) {
    guard voice != nil, let interface else {
      next?()
      return
    }
    voice = nil
    interface.dismissTemplate(animated: true) { _, _ in next?() }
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
