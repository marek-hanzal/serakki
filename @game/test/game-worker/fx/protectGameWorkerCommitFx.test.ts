import { Effect, Exit } from "effect";
import { expect, it } from "vitest";
import { createSessionFixtureFx } from "~test/engine-worker/support/createSessionFixtureFx";

it("finishes the admitted synchronous command when its caller aborts at the commit gate", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const fixture = yield* createSessionFixtureFx();
				const before = yield* fixture.saveFx;
				const controller = new AbortController();
				let admissions = 0;
				const exit = yield* Effect.promise(() =>
					Effect.runPromiseExit(
						fixture.commandFx(
							{
								op: "cheat.setSpeedUp",
								payload: {
									enabled: true,
								},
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
				const after = yield* fixture.saveFx;
				expect(after.state.cheats.speedUpGameplay).toBe(true);
				expect(after.sequence).toBe(before.sequence + 1);
				expect(after.identityCursor).toBe(before.identityCursor);
				expect(after.random).toEqual(before.random);
			}),
		),
	);
});
