import { Effect } from "effect";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";
import type { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";
import { GameSaveBootstrapError } from "~/installed-game/error/GameSaveBootstrapError";
import { readMajorFn } from "~/game-version/fn/readMajorFn";
import type { VersionSchema } from "~/game-version/schema/VersionSchema";

/**
 * The one compatible-save reader: decodes one slot (Current by default) and admits only the
 * directory's gameplay major, without constructing a Game. Bootstrap remains the recovery authority.
 */
export const readGameSaveStateFx = Effect.fn("readGameSaveStateFx")(function* ({
	saveKey,
	version,
	slot = "current",
}: {
	readonly saveKey: GameSaveStorage.Key;
	readonly version: VersionSchema.Type;
	readonly slot?: GameSaveSlotSchema.Type;
}) {
	const bytes = yield* (yield* GameSaveStorage).readFx(saveKey, slot);
	if (bytes === null) return undefined;
	const saved = yield* decodeSerakkiSaveFx(bytes).pipe(
		Effect.mapError(
			(cause) =>
				new GameSaveBootstrapError({
					cause,
					saveKey,
				}),
		),
	);
	if (readMajorFn(saved.version).major !== readMajorFn(version).major)
		return yield* Effect.fail(
			new GameSaveBootstrapError({
				cause: new Error(
					`Save version ${saved.version} is incompatible with directory version ${version}.`,
				),
				saveKey,
			}),
		);
	return {
		bytes,
		checkpoint: saved.checkpoint,
	};
});
