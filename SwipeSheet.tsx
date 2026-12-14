import React, { useRef } from 'react';
import {
  Animated,
  PanResponder,
  StyleProp,
  View,
  ViewStyle,
  useWindowDimensions,
} from 'react-native';

const EDGE = 72;

export default function SwipeSheet({
  onClose,
  style,
  children,
}: {
  onClose?: () => void;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const { height } = useWindowDimensions();
  const y = useRef(new Animated.Value(0)).current;
  const box = useRef<View>(null);
  const top = useRef(0),
    startY = useRef(0);
  const close = useRef(onClose);
  close.current = onClose;
  const back = () =>
    Animated.spring(y, { toValue: 0, bounciness: 0, useNativeDriver: true }).start();
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponderCapture: (e) => {
        startY.current = e.nativeEvent.pageY;
        box.current?.measureInWindow((_x, t) => {
          top.current = t;
        });
        return false;
      },
      onStartShouldSetPanResponder: (e) =>
        !!close.current && e.nativeEvent.pageY - top.current < EDGE,
      onMoveShouldSetPanResponderCapture: (_e, g) =>
        !!close.current &&
        g.dy > 6 &&
        Math.abs(g.dy) > Math.abs(g.dx) &&
        startY.current - top.current < EDGE,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_e, g) => y.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_e, g) => {
        if (g.dy > 90 || g.vy > 0.8)
          Animated.timing(y, { toValue: height, duration: 180, useNativeDriver: true }).start(() =>
            close.current?.()
          );
        else back();
      },
      onPanResponderTerminate: back,
    })
  ).current;
  return (
    <Animated.View
      ref={box as any}
      {...pan.panHandlers}
      onLayout={(e) => {
        top.current = height - e.nativeEvent.layout.height;
      }}
      style={[style, { transform: [{ translateY: y }] }]}
    >
      {children}
    </Animated.View>
  );
}
