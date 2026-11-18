import { Effect } from "effect";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";

/** Entry waits for accepted finalization before deciding whether an exact current Game needs reuse or leave. */
export const readCurrentGameForEntryFx = Effect.gen(function* () {
	const service = yield* GameEngineResourceFx;
	return yield* service.admitCurrentFx;
});
