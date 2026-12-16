import CarPlay
import UIKit

/// Declared in Info.plist for CPTemplateApplicationSceneSessionRoleApplication (only when the CarPlay
/// voice-based conversation entitlement is enabled at prebuild).
@objc(MoodPalsCarPlaySceneDelegate)
public final class MoodPalsCarPlaySceneDelegate: UIResponder, CPTemplateApplicationSceneDelegate {
  public func templateApplicationScene(
    _ templateApplicationScene: CPTemplateApplicationScene,
    didConnect interfaceController: CPInterfaceController
  ) {
    CarPlayController.shared.connect(interfaceController)
  }

  public func templateApplicationScene(
    _ templateApplicationScene: CPTemplateApplicationScene,
    didDisconnectInterfaceController interfaceController: CPInterfaceController
  ) {
    CarPlayController.shared.disconnect()
  }
}
