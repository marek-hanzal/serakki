import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import {
	createSessionConfigFn,
	createSessionOpenFn,
	createSessionFixtureFx,
} from "~test/game-session/fx/createGameSession.test/fixture";

it("reapplying the same template replaces identities in one committed current-space reset", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const fixture = yield* createSessionFixtureFx();
				const before = yield* fixture.checkpointFx;
				yield* fixture.commandFx({
					op: "studio.resetSpace",
					payload: {
						space: before.state.currentSpace,
						spaceUid: 10,
					},
				});
				const after = yield* fixture.checkpointFx;
				expect(after.sequence).toBe(before.sequence + 1);
				expect(after.state.items).toHaveLength(1);
				expect(after.state.items[0]?.id).not.toBe(before.state.items[0]?.id);
				expect(after.state.items[0]?.location).toEqual(before.state.items[0]?.location);
				expect(after.state.spaces).toEqual(before.state.spaces);
			}),
		),
	);
});
it("rejects missing spaces and failed replacement items without clearing the original board", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const config = createSessionConfigFn();
				config.spaces.push({
					...config.spaces[0]!,
					uid: 11,
					title: "Broken",
					board: [
						{
							itemUid: 1,
							x: 0,
							y: 0,
						},
						{
							itemUid: 999,
							x: 1,
							y: 0,
						},
					],
				});
				const fixture = yield* createSessionFixtureFx({
					open: createSessionOpenFn(config),
				});
				const before = yield* fixture.checkpointFx;
				for (const spaceUid of [
					999,
					11,
				]) {
					const result = yield* fixture
						.commandFx({
							op: "studio.resetSpace",
							payload: {
								space: before.state.currentSpace,
								spaceUid,
							},
						})
						.pipe(Effect.result);
					expect(Result.isFailure(result)).toBe(true);
					const after = yield* fixture.checkpointFx;
					expect(after.state).toEqual(before.state);
					expect(after.sequence).toBe(before.sequence);
					expect(after.random).toEqual(before.random);
				}
			}),
		),
	);
});
