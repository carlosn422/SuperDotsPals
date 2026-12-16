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

  // MARK: Scene

  func connect(_ interfaceController: CPInterfaceController) {
    interface = interfaceController
    Self.isConnected = true
    let list = CPListTemplate(title: "MoodPals", sections: sections())
    root = list
    interfaceController.setRootTemplate(list, animated: false, completion: nil)
    startHost()
  }

  func disconnect() {
    Self.isConnected = false
    closing?.cancel()
    voice = nil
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

  private static func round(_ image: UIImage, size: CGFloat) -> UIImage {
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
    let palName = pals.first { $0["id"] as? String == palId }?["name"] as? String
    let langName = langs.first { $0["id"] as? String == lang }?["label"] as? String

    let talk = CPListItem(text: text("talk"), detailText: nil, image: photos[palId])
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

  private func pushPicker(title: String, options: [[String: Any]], selected: String?, event: String) {
    let items = options.map { option -> CPListItem in
      let id = option["id"] as? String ?? ""
      let item = CPListItem(
        text: (option["name"] ?? option["label"]) as? String ?? id,
        detailText: option["detail"] as? String, image: photos[id])
      if id == selected { item.setAccessoryImage(UIImage(systemName: "checkmark")) }
      item.handler = { [weak self] _, done in
        self?.emit(["type": event, "id": id])
        self?.interface?.popTemplate(animated: true, completion: nil)
        done()
      }
      return item
    }
    interface?.pushTemplate(
      CPListTemplate(title: title, sections: [CPListSection(items: items)]), animated: true,
      completion: nil)
  }

  private func voiceTemplate() -> CPVoiceControlTemplate {
    let image = photos[palId]
    let states = Self.callStates.map { id -> CPVoiceControlState in
      let state = CPVoiceControlState(
        identifier: id, titleVariants: [text(id)], image: image, repeats: false)
      if #available(iOS 26.4, *), id != "ended", let icon = UIImage(systemName: "phone.down.fill") {
        let end = CPButton(image: icon) { [weak self] _ in self?.emit(["type": "end"]) }
        end.title = text("end")
        state.actionButtons = [end]
      }
      return state
    }
    return CPVoiceControlTemplate(voiceControlStates: states)
  }

  // MARK: Call state from JS

  func update(phase: String, message: String?) {
    guard let interface else { return }
    closing?.cancel()
    switch phase {
    case "connecting", "listening", "speaking", "saving":
      if let voice {
        voice.activateVoiceControlState(withIdentifier: phase)
      } else {
        let template = voiceTemplate()
        voice = template
        interface.presentTemplate(template, animated: true) { _, _ in
          template.activateVoiceControlState(withIdentifier: phase)
        }
      }
    case "ended":
      guard let voice else { return }
      voice.activateVoiceControlState(withIdentifier: "ended")
      let work = DispatchWorkItem { [weak self] in self?.closeVoice(then: nil) }
      closing = work
      DispatchQueue.main.asyncAfter(deadline: .now() + 1.5, execute: work)
    case "error":
      closeVoice { [weak self] in self?.alert(message ?? "") }
    default:
      closeVoice(then: nil)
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
      self?.interface?.dismissTemplate(animated: true, completion: nil)
    }
    interface.presentTemplate(
      CPAlertTemplate(titleVariants: [message], actions: [ok]), animated: true, completion: nil)
  }
}
