import React from 'react';
import { ThreeCanvas } from '@remotion/three';
import { useThree } from '@react-three/fiber';
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame } from 'remotion';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const ease = { ...clamp, easing: Easing.inOut(Easing.cubic) };

function Camera() {
  const frame = useCurrentFrame();
  const camera = useThree((s) => s.camera);
  camera.position.set(0, interpolate(frame, [0, 120], [1.4, 0], ease), interpolate(frame, [0, 120], [13, 9], ease));
  camera.lookAt(0, 0, 0);
  return null;
}

function Core() {
  const frame = useCurrentFrame();
  const enter = spring({ frame, fps: 60, config: { damping: 18, stiffness: 90 } });
  const open = interpolate(frame, [24, 60], [0, 1], ease);
  const glass = { roughness: 0.12, clearcoat: 1, transparent: true, opacity: 1 - open };
  return (
    <group position={[0, 0, (1 - enter) * -8]} scale={enter * (1 + open * 0.7)}>
      <mesh rotation={[frame / 90, frame / 60, 0]}>
        <icosahedronGeometry args={[1, 4]} />
        <meshPhysicalMaterial color="#10B981" {...glass} />
      </mesh>
      {['#059669', '#34D399', '#0284C7'].map((color, i) => (
        <mesh key={color} rotation={[1.1 + i * 0.7, i * 0.9 + frame / 70, frame / 100]}>
          <torusGeometry args={[1.55 + i * 0.28, 0.055, 32, 220]} />
          <meshPhysicalMaterial color={color} {...glass} />
        </mesh>
      ))}
    </group>
  );
}

const ICONS = [
  'M12 4v2M5 9l1.5 1.5M19 9l-1.5 1.5M3 18h18M7 18a5 5 0 0 1 10 0', // kahvaltı
  'M4 12h16a8 8 0 0 1-16 0zM9 4v4M15 4v4', // öğle
  'M12 8c-8-4-9 11-3 12 2 0 2-1 3-1s1 1 3 1c6-1 5-16-3-12zM12 8c0-3 1-4 3-5', // ara öğün
  'M20 14A8 8 0 1 1 10 4a7 7 0 0 0 10 10z', // akşam
];

function Cards() {
  const frame = useCurrentFrame();
  const settle = interpolate(frame, [70, 105], [0, 1], ease);
  return (
    <AbsoluteFill style={{ perspective: 2600 }}>
      {ICONS.map((d, i) => {
        const p = spring({ frame: frame - 30 - i * 5, fps: 60, config: { damping: 18, stiffness: 90 } });
        const shine = interpolate(frame - i * 4, [55, 90], [-40, 140], clamp);
        return (
          <div key={d} style={{
            position: 'absolute', left: 240, width: 1680, height: 440, top: 820 + i * 560,
            opacity: Math.min(1, p),
            transform: `translateY(${(1 - p) * (1900 - (820 + i * 560))}px) translateZ(${(1 - p) * -900}px) rotateX(${(1 - settle) * 24}deg) rotateY(${(1 - settle) * -16}deg)`,
            borderRadius: 96, border: '4px solid #A7F3D0',
            background: `linear-gradient(110deg, transparent ${shine - 20}%, rgba(167,243,208,.75) ${shine}%, transparent ${shine + 20}%), rgba(255,255,255,.88)`,
            boxShadow: '0 60px 120px rgba(6,95,70,.16)',
            display: 'flex', alignItems: 'center', gap: 90, paddingLeft: 100,
          }}>
            <svg width={220} height={220} viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
              <path d={d} />
            </svg>
            <div>
              <div style={{ width: 760, height: 60, borderRadius: 30, background: '#0B172A', opacity: 0.82 }} />
              <div style={{ width: 520, height: 44, borderRadius: 22, background: '#475569', opacity: 0.3, marginTop: 46 }} />
            </div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
}

export const HomeToPlan3DTransition = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: 'linear-gradient(#F6FAF8, #FFFFFF 52%, #F1F7F4)' }}>
      <ThreeCanvas width={2160} height={3840} camera={{ fov: 40, position: [0, 1.4, 13] }}>
        <Camera />
        <ambientLight intensity={1.4} />
        <directionalLight position={[4, 6, 5]} intensity={3} />
        <pointLight position={[-4, -2, 3]} intensity={40} color="#A7F3D0" />
        <Core />
      </ThreeCanvas>
      <Cards />
      <AbsoluteFill style={{ background: '#F6FAF8', opacity: interpolate(frame, [96, 119], [0, 1], ease) }} />
    </AbsoluteFill>
  );
};
