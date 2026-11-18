import { Effect } from "effect";
import { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";
import { type GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
export interface FilesystemGameSaveFiles extends GameSaveStorage {
	readonly snapshotFx: (
		key: GameSaveStorage.Key,
	) => Effect.Effect<readonly FilesystemGameSaveFiles.Snapshot[], unknown, never>;
}

export namespace FilesystemGameSaveFiles {
	export interface Snapshot {
		readonly slot: GameSaveSlotSchema.Type;
		readonly savedAt: number;
		readonly bytes: Uint8Array;
	}
}
