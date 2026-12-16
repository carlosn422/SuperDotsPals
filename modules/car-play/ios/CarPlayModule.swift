import ExpoModulesCore

public final class CarPlayModule: Module {
  public func definition() -> ModuleDefinition {
    Name("MoodPalsCarPlay")
    Events("onCarPlay")

    OnCreate {
      Task { @MainActor in CarPlayController.shared.module = self }
    }

    // The CarPlay JS host calls this once its listener is attached; true when the car screen is open.
    Function("ready") { () -> Bool in
      CarPlayController.isConnected
    }

    Function("setConfig") { (config: [String: Any]) in
      DispatchQueue.main.async { CarPlayController.shared.update(config: config) }
    }

    Function("setCall") { (phase: String, message: String?) in
      DispatchQueue.main.async { CarPlayController.shared.update(phase: phase, message: message) }
    }
  }

  func emit(_ body: [String: Any]) {
    sendEvent("onCarPlay", body)
  }
}
