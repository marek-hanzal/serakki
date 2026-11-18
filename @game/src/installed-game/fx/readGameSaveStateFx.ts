import { Effect } from "effect";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";
import { GameSaveBootstrapError } from "~/installed-game/error/GameSaveBootstrapError";
import { readMajorFn } from "~/game-version/fn/readMajorFn";
import type { VersionSchema } from "~/game-version/schema/VersionSchema";

/** Admits Current without constructing a Game; bootstrap remains the recovery authority. */
export const readGameSaveStateFx = Effect.fn("readGameSaveStateFx")(function* ({
	saveKey,
	version,
}: {
	readonly saveKey: GameSaveStorage.Key;
	readonly version: VersionSchema.Type;
}) {
	const bytes = yield* (yield* GameSaveStorage).readFx(saveKey);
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
	return saved.checkpoint;
});
