import type { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";

/**
 * Host navigation intent; the installed resource owner settles leave, load and reset.
 * Effect-backed commands reject with the complete Cause so Menu can distinguish rejection from lifecycle failure.
 */
export interface GameMenuNavigation {
	readonly settingsFn?: () => Promise<unknown>;
	readonly cheatsFn?: () => Promise<unknown>;
	readonly mainMenuFn: () => Promise<unknown>;
	readonly loadFn: (slot: GameSaveSlotSchema.Type) => Promise<unknown>;
	readonly hardResetFn: () => Promise<unknown>;
}
