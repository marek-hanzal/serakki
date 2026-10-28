import type { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";

/**
 * Host navigation intent; the installed resource owner settles leave, load and reset.
 * Effect-backed commands reject with the complete Cause so Menu can distinguish rejection from lifecycle failure.
 */
export interface GameMenuNavigation {
	/** Capture before a delayed Load lookup; a superseded source visit cannot navigate afterward. */
	readonly captureLoadAdmissionFn?: () => () => boolean;
	readonly mainMenuFn: () => Promise<unknown>;
	readonly loadFn: (slot: GameSaveSlotSchema.Type) => Promise<unknown>;
	readonly hardResetFn: () => Promise<unknown>;
}
