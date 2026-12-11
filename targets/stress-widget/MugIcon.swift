import SwiftUI

/// MoodPals coffee mug (same drawing as MugIcon.tsx in the app): a pink mug with a handle, coffee filled to `level` (0...1).
/// Pass `tint` for a one-colour mug; leave it nil for full colour.
struct MugGlyph: View {
    var level: Double = 0.48
    var tint: Color? = nil
    private static let cup = Color(red: 249 / 255, green: 227 / 255, blue: 218 / 255)
    private static let line = Color(red: 224 / 255, green: 160 / 255, blue: 144 / 255)
    private static let rim = Color(red: 239 / 255, green: 198 / 255, blue: 184 / 255)
    private static let coffee = Color(red: 169 / 255, green: 112 / 255, blue: 91 / 255)

    var body: some View {
        ZStack {
            MugPart.handle.fill(tint?.opacity(0.6) ?? Self.line)
            MugPart.cup.fill(tint?.opacity(0.22) ?? Self.cup)
            MugCoffee(level: level).fill(tint ?? Self.coffee)
            MugPart.rim.fill(tint?.opacity(0.35) ?? Self.rim)
            MugPart.outline.fill(tint?.opacity(0.6) ?? Self.line)
        }
        .aspectRatio(1, contentMode: .fit)
        .accessibilityHidden(true)
    }
}

/// Maps the mug's 110 x 110 drawing space (x from 4, y from -6) onto `r`.
private struct MugSpace {
    let s: CGFloat, ox: CGFloat, oy: CGFloat
    init(_ r: CGRect) { s = min(r.width, r.height) / 110; ox = r.midX - 59 * s; oy = r.midY - 49 * s }
    func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: ox + x * s, y: oy + y * s) }
    func rect(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat) -> CGRect { CGRect(x: ox + x * s, y: oy + y * s, width: w * s, height: h * s) }
}

private enum MugPart: Shape {
    case cup, rim, handle, outline
    func path(in r: CGRect) -> Path {
        let m = MugSpace(r)
        switch self {
        case .cup: return Path(roundedRect: m.rect(8, 10, 80, 78), cornerRadius: 16 * m.s)
        case .rim: return Path(roundedRect: m.rect(12, 14, 72, 8), cornerRadius: 4 * m.s)
        case .outline: return Path(roundedRect: m.rect(10, 12, 76, 74), cornerRadius: 14 * m.s).strokedPath(StrokeStyle(lineWidth: 4 * m.s))
        case .handle:
            var p = Path()
            p.move(to: m.p(84, 26))
            p.addLine(to: m.p(92, 26))
            p.addArc(center: m.p(92, 40), radius: 14 * m.s, startAngle: .degrees(-90), endAngle: .degrees(90), clockwise: false)
            p.addLine(to: m.p(84, 54))
            return p.strokedPath(StrokeStyle(lineWidth: 9 * m.s))
        }
    }
}

/// Coffee inside the mug, up to `level`, with a small wave on top.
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
        let inner = m.rect(14, 20, 68, 62)
        let top = inner.maxY - inner.height * l, amp = l >= 1 ? 0 : 4 * m.s
        var w = Path()
        w.move(to: CGPoint(x: inner.minX, y: inner.maxY))
        w.addLine(to: CGPoint(x: inner.minX, y: top))
        for x in stride(from: inner.minX, through: inner.maxX, by: max(1, 4 * m.s)) {
            w.addLine(to: CGPoint(x: x, y: top + amp * sin((x - inner.minX) / inner.width * 2 * .pi + l * 10)))
        }
        w.addLine(to: CGPoint(x: inner.maxX, y: inner.maxY))
        w.closeSubpath()
        return w.intersection(Path(roundedRect: inner, cornerRadius: 10 * m.s))
    }
}
