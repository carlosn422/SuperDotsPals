import SwiftUI

/// MoodPals coffee cup (same drawing as MugIcon.tsx in the app): an orange outlined cup with a handle, coffee filled to `level` (0...1).
/// Pass `tint` for a one-colour cup; leave it nil for full colour.
struct MugGlyph: View {
    var level: Double = 0.48
    var tint: Color? = nil
    private static let line = Color(red: 193 / 255, green: 100 / 255, blue: 42 / 255)
    private static let coffee = Color(red: 169 / 255, green: 112 / 255, blue: 91 / 255)

    var body: some View {
        ZStack {
            MugCoffee(level: level).fill(tint?.opacity(0.6) ?? Self.coffee)
            MugPart.handle.fill(tint ?? Self.line)
            MugPart.outline.fill(tint ?? Self.line)
        }
        .aspectRatio(1, contentMode: .fit)
        .accessibilityHidden(true)
    }
}

/// Maps the cup's 82 x 82 drawing space (x and y from 10.5) onto `r`.
private struct MugSpace {
    let s: CGFloat, ox: CGFloat, oy: CGFloat
    init(_ r: CGRect) { s = min(r.width, r.height) / 82; ox = r.midX - 51.5 * s; oy = r.midY - 51.5 * s }
    func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: ox + x * s, y: oy + y * s) }
    func rect(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat) -> CGRect { CGRect(x: ox + x * s, y: oy + y * s, width: w * s, height: h * s) }
    var bowl: Path {
        var p = Path()
        p.move(to: self.p(14, 24))
        p.addLine(to: self.p(74, 24))
        p.addLine(to: self.p(73, 50))
        p.addCurve(to: self.p(44, 79), control1: self.p(73, 68), control2: self.p(62, 79))
        p.addCurve(to: self.p(15, 50), control1: self.p(26, 79), control2: self.p(15, 68))
        p.closeSubpath()
        return p
    }
}

private enum MugPart: Shape {
    case outline, handle
    func path(in r: CGRect) -> Path {
        let m = MugSpace(r)
        switch self {
        case .outline: return m.bowl.strokedPath(StrokeStyle(lineWidth: max(2.4 * m.s, 1.2), lineJoin: .round))
        case .handle:
            var p = Path()
            p.move(to: m.p(73.8, 29))
            p.addLine(to: m.p(76, 29))
            p.addArc(center: m.p(76, 42), radius: 13 * m.s, startAngle: .degrees(-90), endAngle: .degrees(90), clockwise: false)
            p.addLine(to: m.p(72.9, 55))
            return p.strokedPath(StrokeStyle(lineWidth: max(2.4 * m.s, 1.2), lineCap: .butt, lineJoin: .round))
        }
    }
}

/// Coffee inside the cup, up to `level`, with a small wave on top.
private struct MugCoffee: Shape {
    var level: Double
    var animatableData: Double {
        get { level }
        set { level = newValue }
    }
    func path(in r: CGRect) -> Path {
        let l = min(max(level, 0), 1)
        guard l > 0 else { return Path() }
        let m = MugSpace(r)
        let inner = m.rect(14, 30, 60, 49)
        let top = inner.maxY - inner.height * l, amp = l >= 1 ? 0 : 3 * m.s
        var w = Path()
        w.move(to: CGPoint(x: inner.minX, y: inner.maxY))
        w.addLine(to: CGPoint(x: inner.minX, y: top))
        for x in stride(from: inner.minX, through: inner.maxX, by: max(1, 4 * m.s)) {
            w.addLine(to: CGPoint(x: x, y: top + amp * sin((x - inner.minX) / inner.width * 2 * .pi + l * 10)))
        }
        w.addLine(to: CGPoint(x: inner.maxX, y: inner.maxY))
        w.closeSubpath()
        return w.intersection(m.bowl)
    }
}
