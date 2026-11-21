import { Effect } from "effect";
import { expect, it } from "vitest";
import { observeEngineBoardFx } from "~test/engine-worker/support/observeEngineBoardFx";
import { createJobTestConfig, JobTestUids as U } from "~test/production-job/support/jobTestConfig";

it("keeps a reset generation pending against a receipt read before that reset", async () => {
	const config = createJobTestConfig();
	config.spaces.find(({ uid }) => uid === U.home)!.board = [
		{
			itemUid: U.forge,
			x: 0,
			y: 0,
		},
	];
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const fixture = yield* observeEngineBoardFx(config);
				const frame = fixture.readFn();
				expect(fixture.consumeFn(frame)).toEqual({
					pending: false,
				});
				fixture.controlFn("publication.reset");
				expect(fixture.consumeFn(frame)).toEqual({
					pending: true,
				});
			}),
		),
	);
});
