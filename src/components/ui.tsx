import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import Svg, { Circle, Ellipse, Path } from 'react-native-svg';
import { COLORS } from '../theme';

/** Calm warm-cream backdrop. No scenery or decorative pattern. */
export function Backdrop(_props: { variant?: 'home' | 'game' | 'paywall' }) {
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.backdrop]} />;
}

export function PawPrint({
  size,
  color = 'rgba(154,123,110,0.18)',
  style,
}: {
  size: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={style}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Ellipse cx="50" cy="67" rx="25" ry="20" fill={color} />
        <Ellipse cx="20" cy="43" rx="11" ry="15" fill={color} transform="rotate(-18 20 43)" />
        <Ellipse cx="40" cy="29" rx="11" ry="16" fill={color} transform="rotate(-6 40 29)" />
        <Ellipse cx="62" cy="29" rx="11" ry="16" fill={color} transform="rotate(7 62 29)" />
        <Ellipse cx="81" cy="44" rx="11" ry="15" fill={color} transform="rotate(19 81 44)" />
      </Svg>
    </View>
  );
}

export function SparkleIcon({ size = 18, color = '#D9A441' }: { size?: number; color?: string }) {
  return (
    <View style={{ position: 'relative', zIndex: 2, alignSelf: 'center' }}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Path
          d="M50 4 C55 31 69 45 96 50 C69 55 55 69 50 96 C45 69 31 55 4 50 C31 45 45 31 50 4 Z"
          fill={color}
        />
      </Svg>
    </View>
  );
}

export function FlameIcon({ size = 22 }: { size?: number }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 360, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: 420, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [v]);
  return (
    <Animated.View
      style={{
        transform: [
          { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1.1] }) },
          { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['-4deg', '5deg'] }) },
          { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [1, -2] }) },
        ],
      }}
    >
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Path
          d="M50 4 C58 25 83 37 83 63 C83 83 68 96 50 96 C32 96 17 83 17 64 C17 48 28 38 35 26 C39 34 43 39 48 42 C45 29 46 16 50 4 Z"
          fill="#D98A5B"
        />
        <Path
          d="M50 49 C58 59 67 66 67 77 C67 88 60 95 50 95 C40 95 33 88 33 78 C33 67 42 60 50 49 Z"
          fill="#EBC27A"
        />
      </Svg>
    </Animated.View>
  );
}

export function LockIcon({ size = 22 }: { size?: number }) {
  return (
    <View style={{ position: 'relative', zIndex: 2, alignSelf: 'center' }}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Path
          d="M31 45 V34 C31 21 39 12 50 12 C61 12 69 21 69 34 V45"
          fill="none"
          stroke="#B49A88"
          strokeWidth="8"
          strokeLinecap="round"
        />
        <Path d="M23 43 H77 V81 C77 87 73 91 67 91 H33 C27 91 23 87 23 81 Z" fill="#D8B98F" />
        <Circle cx="50" cy="64" r="7" fill="#8A6A55" />
        <Path d="M50 69 V79" stroke="#8A6A55" strokeWidth="6" strokeLinecap="round" />
      </Svg>
    </View>
  );
}

export function StarIcon({ size = 38, filled = true }: { size?: number; filled?: boolean }) {
  return (
    <View style={{ position: 'relative', zIndex: 2, alignSelf: 'center' }}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Path
          d="M50 6 L62 36 L94 38 L69 59 L78 91 L50 73 L22 91 L31 59 L6 38 L38 36 Z"
          fill={filled ? '#E0B34A' : '#E9DED2'}
          stroke={filled ? '#C99A35' : '#D8C8B8'}
          strokeWidth="4"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}

interface AnimatedPressableProps {
  children: React.ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  innerStyle?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  hitSlop?: number;
}

/** Pressable with a springy squash-and-lift response. Transform/opacity only. */
export function AnimatedPressable(props: AnimatedPressableProps) {
  const v = useRef(new Animated.Value(0)).current;
  const animate = (toValue: number) => {
    Animated.spring(v, {
      toValue,
      speed: 42,
      bounciness: toValue === 0 ? 9 : 2,
      useNativeDriver: true,
    }).start();
  };
  return (
    <Animated.View
      style={[
        props.style,
        {
          transform: [
            { scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 0.955] }) },
            { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, 3] }) },
          ],
        },
      ]}
    >
      <Pressable
        accessibilityLabel={props.accessibilityLabel}
        disabled={props.disabled}
        hitSlop={props.hitSlop}
        onPress={props.onPress}
        onPressIn={() => animate(1)}
        onPressOut={() => animate(0)}
        style={[{ flex: 1 }, props.innerStyle]}
      >
        {props.children}
      </Pressable>
    </Animated.View>
  );
}

interface ChunkyButtonProps {
  label: string;
  onPress?: () => void;
  disabled?: boolean;
  colors?: readonly [string, string, string];
  edgeColor?: string;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  children?: React.ReactNode;
}

/**
 * Primary action button. The component name/API is retained from the previous
 * visual pass, but the rendering is now a calm flat pill with no bevel,
 * highlight, or drop shadow. The middle colour is used when a ramp is passed.
 */
export function ChunkyButton(props: ChunkyButtonProps) {
  const backgroundColor = props.colors?.[1] ?? COLORS.accent;
  return (
    <AnimatedPressable
      disabled={props.disabled}
      onPress={props.onPress}
      style={[
        styles.primaryOuter,
        { backgroundColor, opacity: props.disabled ? 0.55 : 1 },
        props.style,
      ]}
      innerStyle={styles.primaryInner}
    >
      {props.children ?? <Text style={[styles.primaryText, props.textStyle]}>{props.label}</Text>}
    </AnimatedPressable>
  );
}

/** Gentle idle bobbing for hero dogs and decorative characters. */
export function IdleBob({
  children,
  delay = 0,
  distance = 7,
  rotate = 2,
  style,
}: {
  children: React.ReactNode;
  delay?: number;
  distance?: number;
  rotate?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(v, { toValue: 1, duration: 1050, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: 1050, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [delay, v]);
  return (
    <Animated.View
      style={[
        style,
        {
          transform: [
            { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -distance] }) },
            { rotate: v.interpolate({ inputRange: [0, 1], outputRange: [`${-rotate}deg`, `${rotate}deg`] }) },
            { scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.025] }) },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

/** Fade/slide entrance used when switching screens or opening cards. */
export function Entrance({
  children,
  delay = 0,
  distance = 18,
  style,
}: {
  children: React.ReactNode;
  delay?: number;
  distance?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, {
      toValue: 1,
      duration: 430,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [delay, v]);
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: v,
          transform: [
            { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] }) },
            { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.985, 1] }) },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: COLORS.bg },
  primaryOuter: {
    minHeight: 54,
    borderRadius: 999,
    overflow: 'hidden',
  },
  primaryInner: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 22,
    paddingVertical: 14,
  },
  primaryText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
    textAlign: 'center',
  },
});
