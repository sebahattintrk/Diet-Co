// frontend/src/components/PageTransitionOverlay.tsx
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEventListener } from 'expo';
import Svg, { Circle, Ellipse } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { useTransitionState } from '../context/PageTransitionContext';
import { TRANSITION_VIDEOS } from './transitionVideo';

export default function PageTransitionOverlay() {
  const { active, finish } = useTransitionState();
  const { i18n } = useTranslation();

  const veil = useRef(new Animated.Value(0)).current;
  const scene = useRef(new Animated.Value(0)).current;
  const [planFailed, setPlanFailed] = useState(false);
  const [chatFailed, setChatFailed] = useState(false);

  const planPlayer = useVideoPlayer(TRANSITION_VIDEOS.plan, (p) => {
    p.loop = false;
    p.muted = true;
    p.audioMixingMode = 'mixWithOthers';
  });

  const chatPlayer = useVideoPlayer(TRANSITION_VIDEOS.chat, (p) => {
    p.loop = false;
    p.muted = true;
    p.audioMixingMode = 'mixWithOthers';
  });

  useEventListener(planPlayer, 'statusChange', ({ status }) => {
    if (status === 'error') setPlanFailed(true);
  });

  useEventListener(chatPlayer, 'statusChange', ({ status }) => {
    if (status === 'error') setChatFailed(true);
  });

  const variant = active?.variant || 'plan';
  const isChat = variant === 'chat';
  const currentSource = isChat ? TRANSITION_VIDEOS.chat : TRANSITION_VIDEOS.plan;
  const currentFailed = isChat ? chatFailed : planFailed;
  const currentPlayer = isChat ? chatPlayer : planPlayer;

  useEffect(() => {
    if (!active) return;

    veil.setValue(0);
    scene.setValue(0);

    if (currentSource && !currentFailed) {
      try {
        currentPlayer.currentTime = 0;
        currentPlayer.play();
      } catch (_) {}
    }

    const animation = Animated.parallel([
      Animated.sequence([
        Animated.timing(veil, {
          toValue: 1,
          duration: 360,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.delay(1240),
        Animated.timing(veil, {
          toValue: 2,
          duration: 400,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
      Animated.timing(scene, {
        toValue: 1,
        duration: 2000,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);

    const safetyTimeout = setTimeout(() => {
      try {
        if (currentSource) currentPlayer.pause();
      } catch (_) {}
      finish();
    }, 2150);

    animation.start(({ finished }) => {
      if (finished) {
        clearTimeout(safetyTimeout);
        try {
          if (currentSource) currentPlayer.pause();
        } catch (_) {}
        finish();
      }
    });

    return () => {
      clearTimeout(safetyTimeout);
      animation.stop();
    };
  }, [active, finish, currentPlayer, currentSource, currentFailed, veil, scene]);

  const at = (out: number[]) => veil.interpolate({ inputRange: [0, 1, 2], outputRange: out });
  const showFallbackSvg = !currentSource || currentFailed;
  const isEn = i18n.language?.startsWith('en');

  const label = isChat
    ? isEn
      ? 'Preparing Your DietCo AI Coach'
      : 'DietCo AI Koçun Hazırlanıyor'
    : isEn
    ? 'Preparing Your AI Meal Plan'
    : 'AI Beslenme Planın Hazırlanıyor';

  return (
    <Animated.View
      pointerEvents={active ? 'auto' : 'none'}
      accessibilityElementsHidden={!active}
      importantForAccessibility={active ? 'yes' : 'no-hide-descendants'}
      style={[
        styles.fill,
        styles.overlay,
        {
          opacity: at([0, 1, 0]),
          transform: [{ translateY: at([0, 0, -10]) }, { scale: at([0.98, 1, 1.01]) }],
        },
      ]}
    >
      <LinearGradient colors={['#F6FAF8', '#FFFFFF', '#F1F7F4']} style={styles.fill} />

      {showFallbackSvg ? (
        <Animated.View
          style={{
            transform: [
              { perspective: 900 },
              { rotateX: scene.interpolate({ inputRange: [0, 1], outputRange: ['55deg', '0deg'] }) },
              { rotateY: scene.interpolate({ inputRange: [0, 1], outputRange: ['-35deg', '12deg'] }) },
              { scale: scene.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1.1] }) },
            ],
          }}
        >
          <Svg width={260} height={260} viewBox="0 0 260 260">
            <Circle cx={130} cy={130} r={46} fill="#10B981" />
            <Circle cx={116} cy={114} r={16} fill="#A7F3D0" opacity={0.8} />
            {['#065F46', '#34D399', '#0284C7'].map((color, i) => (
              <Ellipse
                key={color}
                cx={130}
                cy={130}
                rx={112}
                ry={44}
                fill="none"
                stroke={color}
                strokeWidth={5}
                opacity={0.65}
                rotation={i * 60}
                origin="130, 130"
              />
            ))}
          </Svg>
        </Animated.View>
      ) : (
        <View pointerEvents="none" style={styles.fill}>
          <VideoView
            player={currentPlayer}
            style={styles.fill}
            contentFit="cover"
            nativeControls={false}
            surfaceType={Platform.OS === 'android' ? 'textureView' : undefined}
          />
        </View>
      )}

      <View style={styles.capsule}>
        <Animated.Text style={styles.label} numberOfLines={1} adjustsFontSizeToFit>
          {label}
        </Animated.Text>
        <View style={styles.track}>
          <Animated.View
            style={{
              width: 180,
              height: 3,
              transform: [
                {
                  translateX: scene.interpolate({
                    inputRange: [0, 1],
                    outputRange: [-180, 0],
                  }),
                },
              ],
            }}
          >
            <LinearGradient
              colors={['#A7F3D0', '#10B981', '#059669']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.fill}
            />
          </Animated.View>
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  overlay: { zIndex: 9998, elevation: 49, alignItems: 'center', justifyContent: 'center' },
  capsule: {
    position: 'absolute',
    bottom: '8%',
    maxWidth: '88%',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 32,
    backgroundColor: 'rgba(255,255,255,0.84)',
    borderWidth: 1,
    borderColor: '#FFFFFF',
    shadowColor: '#065F46',
    shadowOpacity: 0.18,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
  },
  label: { fontSize: 15, fontWeight: '700', color: '#0B172A' },
  track: {
    width: 180,
    height: 3,
    marginTop: 10,
    borderRadius: 2,
    overflow: 'hidden',
    backgroundColor: 'rgba(16,185,129,0.15)',
  },
});