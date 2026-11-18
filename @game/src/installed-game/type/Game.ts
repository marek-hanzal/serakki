import { type Effect } from "effect";
import { type GameDirectoryDescriptor } from "~/game-catalog/type/GameDirectoryDescriptor";
import { type PlayableGame } from "~/playable-game/type/PlayableGame";
import { type GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { type GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";
/** One loaded game instance exclusively owned by its package route resource. */
export interface Game extends PlayableGame {
	/** Accepted entry owns its preference acknowledgement and durable save through close. */
	readonly acknowledgeEntryFx: Effect.Effect<boolean, unknown>;
	/** Identifies this exact installed session across presentation reads and command diagnostics. */
	readonly diagnosticSessionId: string;
	readonly manualSaveFx: Effect.Effect<void, unknown>;
	readonly listSavesFx: Effect.Effect<readonly GameSaveStorage.Slot[], unknown>;
	/** Validates and pins the selected bytes before any live session is discarded. */
	readonly prepareRestoreFx: (
		slot: GameSaveSlotSchema.Type,
	) => Effect.Effect<Effect.Effect<void, unknown>, unknown>;
	/** Exact package identity and launcher metadata for this live game. */
	readonly directory: GameDirectoryDescriptor;
	/** Stable filesystem save identity owned by this live game. */
	readonly saveKey: GameSaveStorage.Key;
}
