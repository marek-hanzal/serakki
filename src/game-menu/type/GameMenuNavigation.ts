import type { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";

/** Host navigation intent; the installed resource owner settles leave, load and reset. */
export interface GameMenuNavigation {
	readonly settingsFn?: () => Promise<unknown>;
	readonly cheatsFn?: () => Promise<unknown>;
	readonly mainMenuFn: () => Promise<unknown>;
	readonly loadFn: (slot: GameSaveSlotSchema.Type) => Promise<unknown>;
	readonly hardResetFn: () => Promise<unknown>;
}
