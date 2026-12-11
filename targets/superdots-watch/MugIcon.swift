import SwiftUI

/// MoodPals coffee cup (same drawing as MugIcon.tsx in the app): an orange outlined cup with a handle, coffee filled to `level` (0...1).
/// Pass `tint` for a one-colour cup; leave it nil for full colour.
struct MugGlyph: View {
    var level: Double = 0.48
    var tint: Color? = nil
    private static let body = Color(red: 255 / 255, green: 246 / 255, blue: 238 / 255)
    private static let line = Color(red: 193 / 255, green: 100 / 255, blue: 42 / 255)
    private static let coffee = Color(red: 169 / 255, green: 112 / 255, blue: 91 / 255)

    var body: some View {
        ZStack {
            MugPart.bowl.fill(tint?.opacity(0.22) ?? Self.body)
            MugCoffee(level: level).fill(tint?.opacity(0.6) ?? Self.coffee)
            MugPart.handle.fill(tint ?? Self.line)
            MugPart.outline.fill(tint ?? Self.line)
        }
        .aspectRatio(1, contentMode: .fit)
        .accessibilityHidden(true)
    }
}

/// Maps the cup's 88 x 88 drawing space (x from 8, y from 6) onto `r`.
private struct MugSpace {
    let s: CGFloat, ox: CGFloat, oy: CGFloat
    init(_ r: CGRect) { s = min(r.width, r.height) / 88; ox = r.midX - 52 * s; oy = r.midY - 50 * s }
    func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: ox + x * s, y: oy + y * s) }
    func rect(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat) -> CGRect { CGRect(x: ox + x * s, y: oy + y * s, width: w * s, height: h * s) }
    var bowl: Path {
        var p = Path()
        p.move(to: self.p(14, 24))
        p.addLine(to: self.p(74, 24))
        p.addLine(to: self.p(74, 48))
        p.addCurve(to: self.p(44, 76), control1: self.p(74, 66), control2: self.p(62, 76))
        p.addCurve(to: self.p(14, 48), control1: self.p(26, 76), control2: self.p(14, 66))
        p.closeSubpath()
        return p
    }
}

private enum MugPart: Shape {
    case bowl, outline, handle
    func path(in r: CGRect) -> Path {
        let m = MugSpace(r)
        switch self {
        case .bowl: return m.bowl
        case .outline: return m.bowl.strokedPath(StrokeStyle(lineWidth: 4.5 * m.s, lineJoin: .round))
        case .handle:
            var p = Path()
            p.move(to: m.p(74, 32))
            p.addLine(to: m.p(80, 32))
            p.addArc(center: m.p(80, 43), radius: 11 * m.s, startAngle: .degrees(-90), endAngle: .degrees(90), clockwise: false)
            p.addLine(to: m.p(73, 54))
            return p.strokedPath(StrokeStyle(lineWidth: 4.5 * m.s, lineCap: .round, lineJoin: .round))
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
        let inner = m.rect(14, 30, 64, 46)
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
