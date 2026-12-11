import SwiftUI
import WidgetKit

@main
struct MoodPalsWidgets: WidgetBundle {
    var body: some Widget {
        StressWidget()
        TodayStatusWidget()
        SleepWidget()
        StepsWidget()
        DaylightWidget()
        WaterWidget()
        CaffeineWidget()
        LittleSignalsWidget()
    }
}
