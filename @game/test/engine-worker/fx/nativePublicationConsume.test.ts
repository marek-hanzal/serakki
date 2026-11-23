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
		const board = frame.view.board!;
		expect(
			fixture.commandFn({
				op: "space.reset",
				payload: {
					space: board.space,
					spaceUid: board.spaceUid,
				},
			}).outcome.kind,
		).toBe("ok");
		expect(fixture.consumeFn(frame)).toEqual({
			pending: true,
		});
		const reset = fixture.readFn();
		expect(reset.viewRevision).toBe(frame.viewRevision);
		expect(reset.liveCurrentSpaceChanged).toBeNull();
		expect(reset.resetRevision).toBeGreaterThan(frame.resetRevision);
		expect(fixture.consumeFn(reset)).toEqual({
			pending: false,
		});
	}),
);
