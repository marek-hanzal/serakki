import { Effect } from "effect";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";

/** Entry may reuse or leave only the current usable Game; a terminal resource never authorizes another entry. */
export const readCurrentGameForEntryFx = Effect.gen(function* () {
	const service = yield* GameEngineResourceFx;
	const resource = yield* service.currentFx;
	resource?.assertUsableFn();
	return resource;
});
