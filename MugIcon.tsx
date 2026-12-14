import { useId } from 'react';
import Svg, { ClipPath, Defs, Path } from 'react-native-svg';

// MoodPals coffee cup: orange outlined cup with a handle, filled with coffee up to `level` (0...1).
const FULL = { line: '#C1642A', coffee: '#A9705B' };
const TOP = 30,
  BOTTOM = 79;
const BOWL = 'M14 24 H74 L73 50 C73 68 62 79 44 79 C26 79 15 68 15 50 Z';

const coffeePath = (level: number, phase = 0) => {
  const l = Math.max(0, Math.min(1, level)),
    top = BOTTOM - (BOTTOM - TOP) * l,
    amp = l >= 1 ? 0 : 3;
  let d = `M14 ${BOTTOM} L14 ${top}`;
  for (let x = 14; x <= 78; x += 4)
    d += ` L${x} ${top + amp * Math.sin(((x - 14) / 60) * 2 * Math.PI + phase)}`;
  return d + ` L78 ${BOTTOM} Z`;
};

/** Pass `color` for a one-colour cup (for example white on a coloured button); leave it out for the full-colour cup. */
export function MugIcon({
  size = 24,
  level = 0.48,
  color,
}: {
  size?: number;
  level?: number;
  color?: string;
}) {
  const id = 'mug' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const c = color ? { line: color, coffee: color + '99' } : FULL,
    sw = Math.max(2.4, (1.2 * 82) / size);
  return (
    <Svg width={size} height={size} viewBox="10.5 10.5 82 82">
      <Defs>
        <ClipPath id={id}>
          <Path d={BOWL} />
        </ClipPath>
      </Defs>
      {level > 0 ? (
        <Path d={coffeePath(level, level * 10)} fill={c.coffee} clipPath={`url(#${id})`} />
      ) : null}
      <Path
        d="M73.8 29 H76 a13 13 0 0 1 0 26 H72.9"
        fill="none"
        stroke={c.line}
        strokeWidth={sw}
        strokeLinecap="butt"
        strokeLinejoin="round"
      />
      <Path d={BOWL} fill="none" stroke={c.line} strokeWidth={sw} strokeLinejoin="round" />
    </Svg>
  );
}
