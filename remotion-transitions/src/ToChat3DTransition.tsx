// remotion-transitions/src/ToChat3DTransition.tsx
import React from 'react';
import {
  AbsoluteFill,
  Easing,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

const PALETTE = {
  bgTop: '#F6FAF8',
  bgMid: '#FFFFFF',
  bgBottom: '#ECFDF5',
  emeraldDeep: '#065F46',
  emerald: '#059669',
  emeraldLight: '#10B981',
  emeraldBright: '#34D399',
  mint: '#A7F3D0',
  sky: '#0284C7',
  cyan: '#06B6D4',
  ink: '#0B172A',
};

const ORBIT_NODES = [
  { angle: 0, rx: 640, ry: 230, size: 34, color: '#10B981', speed: 1.0, zBias: 1 },
  { angle: 60, rx: 720, ry: 270, size: 26, color: '#0284C7', speed: -0.85, zBias: -1 },
  { angle: 120, rx: 580, ry: 210, size: 30, color: '#34D399', speed: 1.15, zBias: 1 },
  { angle: 180, rx: 760, ry: 290, size: 24, color: '#059669', speed: -0.95, zBias: 1 },
  { angle: 240, rx: 620, ry: 240, size: 32, color: '#06B6D4', speed: 0.9, zBias: -1 },
  { angle: 300, rx: 700, ry: 260, size: 28, color: '#A7F3D0', speed: -1.1, zBias: 1 },
];

const CHAT_CARDS = [
  {
    id: 'user-1',
    isUser: true,
    yOffset: -540,
    xOffset: 150,
    delay: 24,
    width: 1120,
    height: 220,
    rotZ: -3.5,
  },
  {
    id: 'ai-1',
    isUser: false,
    yOffset: -190,
    xOffset: -90,
    delay: 32,
    width: 1340,
    height: 340,
    rotZ: 2.2,
  },
  {
    id: 'user-2',
    isUser: true,
    yOffset: 220,
    xOffset: 170,
    delay: 40,
    width: 1040,
    height: 210,
    rotZ: -2.4,
  },
  {
    id: 'ai-2',
    isUser: false,
    yOffset: 560,
    xOffset: -70,
    delay: 48,
    width: 1380,
    height: 310,
    rotZ: 1.8,
  },
];

export const ToChat3DTransition: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();

  // Yumuşak giriş (0-18) ve yumuşak çıkış (94-120)
  const introOpacity = interpolate(frame, [0, 18], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic),
  });

  const outroOpacity = interpolate(frame, [94, 120], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic),
  });

  const masterOpacity = introOpacity * outroOpacity;

  // Sinematik 3D Kamera Dolly & Tilt
  const cameraScale = interpolate(frame, [0, 120], [0.9, 1.07], {
    easing: Easing.bezier(0.22, 1, 0.36, 1),
  });
  const cameraTilt = interpolate(frame, [0, 60, 120], [-3.5, 0.8, 0], {
    easing: Easing.inOut(Easing.cubic),
  });
  const cameraY = interpolate(frame, [0, 120], [70, -45], {
    easing: Easing.inOut(Easing.cubic),
  });

  // Merkez AI Nöral Çekirdek Nabzı
  const coreSpring = spring({
    frame,
    fps,
    config: { damping: 16, stiffness: 95, mass: 0.9 },
  });
  const corePulse = 1 + Math.sin((frame / 60) * Math.PI * 2.4) * 0.045;
  const ringRotate1 = interpolate(frame, [0, 120], [0, 210]);
  const ringRotate2 = interpolate(frame, [0, 120], [45, -185]);
  const ringRotate3 = interpolate(frame, [0, 120], [-30, 165]);

  // Nöral Tarama Dalga Işını (Frame 54 - 92)
  const scanProgress = interpolate(frame, [54, 92], [-1200, 1350], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic),
  });
  const scanOpacity = interpolate(frame, [52, 60, 84, 94], [0, 0.9, 0.9, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <AbsoluteFill
      style={{
        background: `linear-gradient(165deg, ${PALETTE.bgTop} 0%, ${PALETTE.bgMid} 46%, ${PALETTE.bgBottom} 100%)`,
        overflow: 'hidden',
      }}
    >
      {/* Katman 1: Volumetrik Aurora Işık Bulutları ve 3D Perspektif Izgara */}
      <AbsoluteFill style={{ opacity: masterOpacity }}>
        <div
          style={{
            position: 'absolute',
            top: -320,
            right: -280,
            width: 1650,
            height: 1650,
            borderRadius: '50%',
            background:
              'radial-gradient(circle, rgba(16,185,129,0.24) 0%, rgba(167,243,208,0.08) 52%, transparent 72%)',
            transform: `translateY(${interpolate(frame, [0, 120], [-40, 80])}px)`,
          }}
        />
        <div
          style={{
            position: 'absolute',
            top: height * 0.32,
            left: -380,
            width: 1550,
            height: 1550,
            borderRadius: '50%',
            background:
              'radial-gradient(circle, rgba(6,182,212,0.18) 0%, rgba(2,132,199,0.06) 55%, transparent 75%)',
            transform: `translateX(${interpolate(frame, [0, 120], [-50, 70])}px)`,
          }}
        />
        <div
          style={{
            position: 'absolute',
            bottom: -360,
            right: -240,
            width: 1600,
            height: 1600,
            borderRadius: '50%',
            background:
              'radial-gradient(circle, rgba(52,211,153,0.22) 0%, rgba(167,243,208,0.06) 55%, transparent 75%)',
          }}
        />

        {/* İnce 3D Perspektif Zemin Izgarası */}
        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          style={{ position: 'absolute', inset: 0, opacity: 0.35 }}
        >
          <defs>
            <linearGradient id="gridFade" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10B981" stopOpacity="0" />
              <stop offset="50%" stopColor="#059669" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
            </linearGradient>
          </defs>
          {Array.from({ length: 13 }).map((_, idx) => {
            const x = (width / 12) * idx;
            return (
              <line
                key={`v-${idx}`}
                x1={width / 2 + (x - width / 2) * 0.45}
                y1={0}
                x2={x}
                y2={height}
                stroke="url(#gridFade)"
                strokeWidth={2}
              />
            );
          })}
          {Array.from({ length: 16 }).map((_, idx) => {
            const y = (height / 15) * idx;
            return (
              <line
                key={`h-${idx}`}
                x1={0}
                y1={y}
                x2={width}
                y2={y}
                stroke="url(#gridFade)"
                strokeWidth={2}
              />
            );
          })}
        </svg>
      </AbsoluteFill>

      {/* Kamera Rig Katmanı */}
      <AbsoluteFill
        style={{
          opacity: masterOpacity,
          alignItems: 'center',
          justifyContent: 'center',
          transform: `translateY(${cameraY}px) scale(${cameraScale}) rotate(${cameraTilt}deg)`,
        }}
      >
        {/* Katman 2: Çok Eksenli 3D Nöral Jiroskop & AI Çekirdeği */}
        <div
          style={{
            position: 'absolute',
            width: 1450,
            height: 1450,
            alignItems: 'center',
            justifyContent: 'center',
            display: 'flex',
            transform: `scale(${coreSpring * corePulse})`,
            opacity: interpolate(frame, [0, 26, 75, 110], [0.4, 1, 0.55, 0.25], {
              extrapolateRight: 'clamp',
            }),
          }}
        >
          <svg width={1450} height={1450} viewBox="0 0 1450 1450">
            <defs>
              <radialGradient id="coreSphere" cx="38%" cy="32%" r="65%">
                <stop offset="0%" stopColor="#A7F3D0" stopOpacity="0.95" />
                <stop offset="45%" stopColor="#10B981" stopOpacity="0.88" />
                <stop offset="85%" stopColor="#059669" stopOpacity="0.95" />
                <stop offset="100%" stopColor="#065F46" stopOpacity="1" />
              </radialGradient>
              <linearGradient id="ringEmerald" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#059669" stopOpacity="0.85" />
                <stop offset="50%" stopColor="#A7F3D0" stopOpacity="0.2" />
                <stop offset="100%" stopColor="#34D399" stopOpacity="0.9" />
              </linearGradient>
              <linearGradient id="ringSky" x1="100%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#0284C7" stopOpacity="0.8" />
                <stop offset="50%" stopColor="#38BDF8" stopOpacity="0.15" />
                <stop offset="100%" stopColor="#10B981" stopOpacity="0.85" />
              </linearGradient>
            </defs>

            {/* Dış Jiroskop Halkası 1 */}
            <g transform={`rotate(${ringRotate1} 725 725)`}>
              <ellipse
                cx={725}
                cy={725}
                rx={640}
                ry={250}
                fill="none"
                stroke="url(#ringEmerald)"
                strokeWidth={10}
              />
              <ellipse
                cx={725}
                cy={725}
                rx={640}
                ry={250}
                fill="none"
                stroke="#059669"
                strokeWidth={4}
                strokeDasharray="14 28"
                opacity={0.65}
              />
            </g>

            {/* Orta Jiroskop Halkası 2 */}
            <g transform={`rotate(${ringRotate2} 725 725)`}>
              <ellipse
                cx={725}
                cy={725}
                rx={540}
                ry={210}
                fill="none"
                stroke="url(#ringSky)"
                strokeWidth={9}
              />
            </g>

            {/* İç Jiroskop Halkası 3 */}
            <g transform={`rotate(${ringRotate3} 725 725)`}>
              <ellipse
                cx={725}
                cy={725}
                rx={430}
                ry={175}
                fill="none"
                stroke="#10B981"
                strokeWidth={7}
                opacity={0.75}
              />
            </g>

            {/* Merkez 3D Cam Küre */}
            <circle cx={725} cy={725} r={215} fill="url(#coreSphere)" />
            <circle
              cx={725}
              cy={725}
              r={215}
              fill="none"
              stroke="#FFFFFF"
              strokeWidth={5}
              opacity={0.8}
            />
            {/* Specular Işık Yansıması */}
            <ellipse
              cx={655}
              cy={640}
              rx={78}
              ry={44}
              transform="rotate(-28 655 640)"
              fill="#FFFFFF"
              opacity={0.55}
            />

            {/* Merkez AI Sparkle İkonu */}
            <g transform="translate(725, 725)">
              <path
                d="M0 -84 C10 -24 24 -10 84 0 C24 10 10 24 0 84 C-10 24 -24 10 -84 0 C-24 -10 -10 -24 0 -84 Z"
                fill="#FFFFFF"
                opacity={0.96}
              />
              <circle cx={68} cy={-64} r={14} fill="#FFFFFF" opacity={0.9} />
              <circle cx={-62} cy={66} r={10} fill="#A7F3D0" opacity={0.95} />
            </g>
          </svg>
        </div>

        {/* Katman 3: Yörüngedeki 3D Makro & Nöral Düğüm Küreleri */}
        {ORBIT_NODES.map((node, i) => {
          const rad = ((node.angle + frame * 2.4 * node.speed) * Math.PI) / 180;
          const nx = Math.cos(rad) * node.rx;
          const ny = Math.sin(rad) * node.ry + (i - 2.5) * 190;
          const depthScale = 0.8 + ((Math.sin(rad) + 1) / 2) * 0.55;

          return (
            <div
              key={i}
              style={{
                position: 'absolute',
                width: node.size * 2.2,
                height: node.size * 2.2,
                borderRadius: '50%',
                background: `radial-gradient(circle at 32% 30%, #FFFFFF 0%, ${node.color} 55%, #065F46 100%)`,
                boxShadow: `0 22px 48px rgba(5, 150, 105, 0.25)`,
                border: '3px solid rgba(255,255,255,0.85)',
                transform: `translate(${nx}px, ${ny}px) scale(${depthScale})`,
                opacity: 0.88,
              }}
            />
          );
        })}

        {/* Katman 4: 4 Katmanlı VisionOS Cam Sohbet & AI Analiz Kartları */}
        {CHAT_CARDS.map((card, index) => {
          const cardProg = spring({
            frame: Math.max(0, frame - card.delay),
            fps,
            config: { damping: 17, stiffness: 105, mass: 0.85 },
          });

          const slideX = interpolate(
            cardProg,
            [0, 1],
            [card.isUser ? 340 : -340, card.xOffset]
          );
          const slideY = interpolate(cardProg, [0, 1], [card.yOffset + 180, card.yOffset]);
          const cardScale = interpolate(cardProg, [0, 1], [0.76, 1]);
          const cardOpacity = interpolate(cardProg, [0, 0.35, 1], [0, 1, 1]);

          // Tarama ışını kartın üzerinden geçerken mikro parlama
          const distToScan = Math.abs(card.yOffset - scanProgress);
          const glowBoost = interpolate(distToScan, [0, 260], [1, 0], {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          });

          return (
            <div
              key={card.id}
              style={{
                position: 'absolute',
                width: card.width,
                height: card.height,
                borderRadius: 58,
                padding: '38px 46px',
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 34,
                background: card.isUser
                  ? 'linear-gradient(135deg, #059669 0%, #10B981 100%)'
                  : 'rgba(255, 255, 255, 0.92)',
                border: card.isUser
                  ? '4px solid rgba(167, 243, 208, 0.8)'
                  : `4px solid rgba(167, 243, 208, ${0.65 + glowBoost * 0.35})`,
                boxShadow: card.isUser
                  ? '0 34px 70px rgba(5, 150, 105, 0.28)'
                  : `0 36px 80px rgba(6, 78, 59, ${0.12 + glowBoost * 0.14})`,
                opacity: cardOpacity,
                transform: `translate(${slideX}px, ${slideY}px) scale(${
                  cardScale + glowBoost * 0.025
                }) rotate(${card.rotZ * (1 - cardProg * 0.55)}deg)`,
              }}
            >
              {/* Sol İkon Rozeti */}
              <div
                style={{
                  width: 112,
                  height: 112,
                  borderRadius: 36,
                  flexShrink: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: card.isUser
                    ? 'rgba(255, 255, 255, 0.22)'
                    : 'linear-gradient(135deg, #ECFDF5 0%, #D1FAE5 100%)',
                  border: '3px solid rgba(255,255,255,0.7)',
                }}
              >
                <svg width={58} height={58} viewBox="0 0 58 58">
                  {card.isUser ? (
                    <path
                      d="M14 31 L25 42 L45 18"
                      fill="none"
                      stroke="#FFFFFF"
                      strokeWidth={6.5}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ) : (
                    <path
                      d="M29 6 C32 20 38 26 52 29 C38 32 32 38 29 52 C26 38 20 32 6 29 C20 26 26 20 29 6 Z"
                      fill="#059669"
                    />
                  )}
                </svg>
              </div>

              {/* Sağ İçerik Çubukları (Dil Bağımsız Görsel Ritim) */}
              <div
                style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 22,
                }}
              >
                <div
                  style={{
                    width: card.isUser ? '78%' : '86%',
                    height: 24,
                    borderRadius: 12,
                    background: card.isUser ? 'rgba(255,255,255,0.92)' : '#0B172A',
                    opacity: card.isUser ? 0.95 : 0.82,
                  }}
                />
                <div
                  style={{
                    width: card.isUser ? '54%' : '68%',
                    height: 20,
                    borderRadius: 10,
                    background: card.isUser ? 'rgba(255,255,255,0.65)' : '#059669',
                    opacity: 0.72,
                  }}
                />
                {!card.isUser && (
                  <div style={{ display: 'flex', flexDirection: 'row', gap: 16, marginTop: 4 }}>
                    <div
                      style={{
                        width: 190,
                        height: 36,
                        borderRadius: 18,
                        background: '#ECFDF5',
                        border: '2px solid #A7F3D0',
                      }}
                    />
                    <div
                      style={{
                        width: 160,
                        height: 36,
                        borderRadius: 18,
                        background: '#F0F9FF',
                        border: '2px solid #BAE6FD',
                      }}
                    />
                    <div
                      style={{
                        width: 150,
                        height: 36,
                        borderRadius: 18,
                        background: '#FFFBEB',
                        border: '2px solid #FDE68A',
                      }}
                    />
                  </div>
                )}
              </div>

              {/* Sağ Onay Noktası */}
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 22,
                  background: card.isUser ? '#A7F3D0' : '#10B981',
                  opacity: 0.35 + cardProg * 0.65,
                }}
              />
            </div>
          );
        })}

        {/* Katman 5: AI Nöral Tarama Işık Dalgası */}
        <div
          style={{
            position: 'absolute',
            left: -200,
            right: -200,
            height: 26,
            borderRadius: 13,
            background:
              'linear-gradient(90deg, transparent 0%, #34D399 25%, #A7F3D0 50%, #34D399 75%, transparent 100%)',
            boxShadow: '0 0 90px 28px rgba(16, 185, 129, 0.45)',
            opacity: scanOpacity,
            transform: `translateY(${scanProgress}px)`,
          }}
        />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};