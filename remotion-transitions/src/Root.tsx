// remotion-transitions/src/Root.tsx
import React from 'react';
import { Composition } from 'remotion';
import { HomeToPlan3DTransition } from './HomeToPlan3DTransition';
import { ToChat3DTransition } from './ToChat3DTransition';

export const Root: React.FC = () => {
  return (
    <>
      <Composition
        id="HomeToPlan3DTransition"
        component={HomeToPlan3DTransition}
        durationInFrames={120}
        fps={60}
        width={2160}
        height={3840}
      />
      <Composition
        id="ToChat3DTransition"
        component={ToChat3DTransition}
        durationInFrames={120}
        fps={60}
        width={2160}
        height={3840}
      />
    </>
  );
};