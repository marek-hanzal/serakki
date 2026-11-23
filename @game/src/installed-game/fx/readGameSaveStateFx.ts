import { Effect } from "effect";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";
import type { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";
import { GameSaveSlotError } from "~/installed-game/error/GameSaveSlotError";
import { readMajorFn } from "~/game-version/fn/readMajorFn";
import type { VersionSchema } from "~/game-version/schema/VersionSchema";

/**
 * The one compatible-save reader: decodes one slot (Current by default) and admits only the
 * directory's gameplay major, without constructing a Game. An absent slot reads as `undefined`; an
 * inadmissible one fails with the neutral `GameSaveSlotError`; only bootstrap maps it to `GameSaveBootstrapError`.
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
				new GameSaveSlotError({
					cause,
					saveKey,
					slot,
				}),
		),
	);
	if (readMajorFn(saved.version).major !== readMajorFn(version).major)
		return yield* Effect.fail(
			new GameSaveSlotError({
				cause: new Error(
					`Save version ${saved.version} is incompatible with directory version ${version}.`,
				),
				saveKey,
				slot,
			}),
		);
	return {
		bytes,
		checkpoint: saved.checkpoint,
	};
});
