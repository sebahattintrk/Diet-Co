// Videoyu render ettikten sonra null yerine şu satırı yazın:
// require('../../assets/transitions/home-to-plan-4k.mp4')
export type TransitionVariant = 'plan' | 'chat';

export const TRANSITION_VIDEOS: Record<TransitionVariant, number | null> = {
  plan: require('../../assets/transitions/home-to-plan-4k.mp4'),
  chat: require('../../assets/transitions/to-chat-4k.mp4'),
};