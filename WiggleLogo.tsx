import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, Text, View } from 'react-native';
import { useFonts, Fredoka_700Bold } from '@expo-google-fonts/fredoka';

const OUTLINE = '#3B1340';
const LETTERS = [...'MoodPals'].map((ch, i) => ({ ch, color: i < 4 ? '#FF8A1F' : '#22BDB8' }));
// React Native has no text stroke, so the outline is dark copies of each letter nudged around it, plus a deeper one below for depth.
const RING = [
  [-3, 0],
  [3, 0],
  [0, -3],
  [0, 3],
  [-2, -2],
  [2, -2],
  [-2, 2],
  [2, 2],
  [0, 6],
  [-2, 5],
  [2, 5],
];
const font = { fontFamily: 'Fredoka_700Bold', fontSize: 54, lineHeight: 68 } as const;

// Calls onDone after the first full wave; keeps waving if the app is still loading.
export default function WiggleLogo({ onDone }: { onDone?: () => void }) {
  const [loaded, fontError] = useFonts({ Fredoka_700Bold });
  const done = useRef(onDone);
  done.current = onDone;
  const anims = useRef(LETTERS.map(() => new Animated.Value(0))).current;
  useEffect(() => {
    if (fontError) {
      done.current?.();
      return;
    }
    if (!loaded) return;
    let anim: Animated.CompositeAnimation | undefined,
      cancelled = false,
      timer: ReturnType<typeof setTimeout> | undefined;
    const wave = () =>
      Animated.stagger(
        90,
        anims.map((a) =>
          Animated.sequence([
            Animated.timing(a, {
              toValue: 1,
              duration: 220,
              easing: Easing.out(Easing.quad),
              useNativeDriver: true,
            }),
            Animated.timing(a, {
              toValue: 0,
              duration: 320,
              easing: Easing.bounce,
              useNativeDriver: true,
            }),
          ])
        )
      );
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (cancelled) return;
        if (reduce) {
          timer = setTimeout(() => done.current?.(), 800);
          return;
        }
        anim = wave();
        anim.start(({ finished }) => {
          if (!finished || cancelled) return;
          done.current?.();
          anim = Animated.loop(wave());
          anim.start();
        });
      });
    return () => {
      cancelled = true;
      anim?.stop();
      if (timer) clearTimeout(timer);
    };
  }, [loaded, fontError]);
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="MoodPals is loading"
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#E6F6EF',
      }}
    >
      {loaded ? (
        <>
          <View style={{ flexDirection: 'row' }}>
            {LETTERS.map((l, i) => (
              <Animated.View
                key={i}
                style={{
                  marginHorizontal: -1,
                  transform: [
                    {
                      translateY: anims[i].interpolate({
                        inputRange: [0, 1],
                        outputRange: [0, -16],
                      }),
                    },
                    {
                      rotate: anims[i].interpolate({
                        inputRange: [0, 1],
                        outputRange: ['0deg', i % 2 ? '8deg' : '-8deg'],
                      }),
                    },
                  ],
                }}
              >
                {RING.map(([x, y], k) => (
                  <Text
                    key={k}
                    style={[font, { position: 'absolute', left: x, top: y, color: OUTLINE }]}
                  >
                    {l.ch}
                  </Text>
                ))}
                <Text style={[font, { color: l.color }]}>{l.ch}</Text>
              </Animated.View>
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}
