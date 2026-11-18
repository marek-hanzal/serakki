import { Effect, Exit } from "effect";
import { expect, it } from "vitest";
import { createSessionFixtureFx } from "~test/game-session/fx/createGameSession.test/fixture";

it("finishes the admitted synchronous command when its caller aborts at the commit gate", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const fixture = yield* createSessionFixtureFx();
				const before = yield* fixture.checkpointFx;
				const controller = new AbortController();
				let admissions = 0;
				const exit = yield* Effect.promise(() =>
					Effect.runPromiseExit(
						fixture.commandFx(
							{
								op: "game.acknowledgeEntry",
								payload: {},
							},
							() => {
								admissions++;
								controller.abort();
								return true;
							},
						),
						{
							signal: controller.signal,
						},
					),
				);
				expect(controller.signal.aborted).toBe(true);
				expect(Exit.isSuccess(exit)).toBe(true);
				expect(admissions).toBe(1);
				const after = yield* fixture.checkpointFx;
				expect(after.state.entrySeen).toBe(true);
				expect(after.sequence).toBe(before.sequence + 1);
				expect(after.identityCursor).toBe(before.identityCursor);
				expect(after.random).toEqual(before.random);
			}),
		),
	);
});
