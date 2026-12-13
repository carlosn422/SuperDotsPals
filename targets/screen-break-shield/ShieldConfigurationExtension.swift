import ManagedSettings
import ManagedSettingsUI
import UIKit

/// The Joy break screen iOS shows on paused apps. Apple shields only allow one still image at a system-set
/// size, so Joy is a tightly cropped frame of her animation; the animated Joy is used inside MoodPals.
class ShieldConfigurationExtension: ShieldConfigurationDataSource {
  private static func rgb(_ hex: UInt32) -> UIColor {
    UIColor(red: CGFloat(hex >> 16 & 0xFF) / 255, green: CGFloat(hex >> 8 & 0xFF) / 255, blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
  }
  // Always dark, so the MoodPal stands out like a calm night screen in light and dark mode.
  private static let background = rgb(0x0B0B0F)
  private static let ink = UIColor.white
  private static let body = rgb(0xA1A1A8)
  private static let green = rgb(0x34C759)
  private static let muted = rgb(0x9A9AA0)

  /// Text in the MoodPals language picked on the iPhone (saved to the App Group as "lang").
  private var spanish: Bool {
    (Self.group?.string(forKey: "lang") ?? Locale.preferredLanguages.first ?? "en").hasPrefix("es")
  }

  private var joyBreak: ShieldConfiguration {
    ShieldConfiguration(
      backgroundBlurStyle: nil,
      backgroundColor: Self.background,
      icon: UIImage(named: "joy_break"),
      title: .init(text: spanish ? "¡Hora de un descanso!" : "Time for a break!", color: Self.ink),
      subtitle: .init(text: spanish ? "¡Buen trabajo! Tomemos un pequeño descanso de la pantalla." : "Great job! Let's take a little break from the screen.", color: Self.body),
      primaryButtonLabel: .init(text: "OK", color: .white),
      primaryButtonBackgroundColor: Self.green,
      secondaryButtonLabel: nil)
  }

  private static let group = UserDefaults(suiteName: "group.com.superdotspals.wellnest")

  /// A Screen Break (timer ended or locked from the Watch) wins over the owner's own daily limit.
  private var screenBreakOn: Bool {
    guard let group = Self.group else { return true }
    if group.bool(forKey: "screenBreak.manualLock") { return true }
    guard let data = group.data(forKey: "screenBreak.session"),
          let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return false }
    return json["status"] as? String == "restricted"
  }

  /// The owner's daily limit.
  private var dailyLimit: ShieldConfiguration {
    ShieldConfiguration(
      backgroundBlurStyle: nil,
      backgroundColor: Self.background,
      icon: UIImage(named: "joy_break"),
      title: .init(text: spanish ? "Límite diario alcanzado" : "Daily Limit Reached", color: Self.ink),
      subtitle: .init(text: spanish ? "Es hora de alejarte y recargar energía.\nLlegaste a tu límite de pantalla de hoy." : "Time to step away and recharge.\nYou've reached your screen limit for today.", color: Self.body),
      primaryButtonLabel: .init(text: spanish ? "Tomar un descanso" : "Take a break", color: .white),
      primaryButtonBackgroundColor: Self.green,
      secondaryButtonLabel: .init(text: spanish ? "Lo necesito hoy" : "I need it today", color: Self.muted))
  }

  private var current: ShieldConfiguration { screenBreakOn ? joyBreak : dailyLimit }

  override func configuration(shielding application: Application) -> ShieldConfiguration { current }
  override func configuration(shielding application: Application, in category: ActivityCategory) -> ShieldConfiguration { current }
  override func configuration(shielding webDomain: WebDomain) -> ShieldConfiguration { current }
  override func configuration(shielding webDomain: WebDomain, in category: ActivityCategory) -> ShieldConfiguration { current }
}
