import { Effect } from "effect";
import { match } from "ts-pattern";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";

/** Entry waits for admitted Game operations before deciding whether an exact current Game needs reuse or leave. */
export const readCurrentGameForEntryFx = Effect.gen(function* () {
	const service = yield* GameEngineResourceFx;
	return yield* match(yield* service.settledFx)
		.with(
			{
				_tag: "Broken",
			},
			({ error }) => Effect.fail(error),
		)
		.with(
			{
				_tag: "Active",
			},
			({ resource }) => {
				const failure = resource.getCriticalFailureFn();
				return failure === null ? Effect.succeed(resource) : Effect.fail(failure);
			},
		)
		.otherwise(() => Effect.succeed(null));
});
