import { Effect } from "effect";
import { expect, it } from "@effect/vitest";
import { observeEngineBoardFx } from "~test/engine-worker/support/observeEngineBoardFx";
import { createJobTestConfig, JobTestUids as U } from "~test/production-job/support/jobTestConfig";

it.effect("keeps a reset generation pending against a receipt read before that reset", () =>
	Effect.gen(function* () {
		const config = createJobTestConfig();
		config.spaces.find(({ uid }) => uid === U.home)!.board = [
			{
				itemUid: U.forge,
				x: 0,
				y: 0,
			},
		];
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
);
