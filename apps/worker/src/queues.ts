export const QUEUE_NAMES = {
  DEFAULT: 'default',
  RESEARCH_PERMITS: 'research-permits',
  DEAD_LETTER: 'dead-letter',
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];
