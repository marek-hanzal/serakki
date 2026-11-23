import { Option } from "effect";
import { readExactCauseFailureFn } from "~/effect-cause/fn/readExactCauseFailureFn";
import { type GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { GameSaveBootstrapError } from "~/installed-game/error/GameSaveBootstrapError";
import { type GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";

/**
 * The save a discard of `failure` requested for `packageId` clears. Only an exact
 * `GameSaveBootstrapError` of that same package qualifies; a mixed Cause, another
 * package's receipt or a foreign save key never authorizes clearing a save.
 */
export const readFailedGameSaveKeyFn = (
	failure: GameEngineResourceFx.BootstrapFailure,
	packageId: string,
): GameSaveStorage.Key | undefined => {
	if (failure.packageId !== packageId) return undefined;
	const error = Option.getOrUndefined(readExactCauseFailureFn(failure.cause));
	return error instanceof GameSaveBootstrapError && error.saveKey.packageId === packageId
		? error.saveKey
		: undefined;
};
