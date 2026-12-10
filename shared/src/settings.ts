// The settings that the host can change in the lobby, and their limits.

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 12;
export const MAX_NOTE_LENGTH = 40;
export const MAX_HINT_LENGTH = 80;
export const MAX_GUESS_LENGTH = 60;
export const MAX_QUESTION_LENGTH = 100;

export const CATEGORIES = [
  { id: 'anyone', label: 'Anyone' },
  { id: 'famous', label: 'Famous people' },
  { id: 'fictional', label: 'Fictional characters' },
  { id: 'animals', label: 'Animals' },
  { id: 'screen', label: 'Movies and TV' },
  { id: 'games', label: 'Video game characters' },
  { id: 'custom', label: 'Custom' },
] as const;

export type CategoryId = (typeof CATEGORIES)[number]['id'];

export const TURN_SECONDS = [0, 30, 60, 90, 120] as const;
export type TurnSeconds = (typeof TURN_SECONDS)[number];

export interface Settings {
  category: CategoryId;
  customCategory: string | null;
  turnSeconds: TurnSeconds;
  hints: boolean;
  hintAfter: number;
}

export const DEFAULT_SETTINGS: Settings = {
  category: 'anyone',
  customCategory: null,
  turnSeconds: 60,
  hints: true,
  hintAfter: 3,
};

export const HINT_AFTER_MIN = 1;
export const HINT_AFTER_MAX = 5;
export const MAX_CUSTOM_CATEGORY_LENGTH = 40;

export function categoryLabel(settings: Settings): string {
  if (settings.category === 'custom' && settings.customCategory) {
    return settings.customCategory;
  }
  return CATEGORIES.find((c) => c.id === settings.category)?.label ?? 'Anyone';
}
