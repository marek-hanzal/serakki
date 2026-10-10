import { Cause, Effect, Exit } from "effect";
import { expect, it } from "vitest";
import { createElectronTickClockFx } from "~/game-tick/fx/createElectronTickClockFx";

it("rejects a malformed native clock instead of feeding NaN into Tick scheduling", async () => {
	const clockFx = Effect.runSync(
		createElectronTickClockFx(() => ({
			readTickTimeFn: async () => Number.NaN,
		})),
	);
	const exit = await Effect.runPromiseExit(clockFx);
	expect(Exit.isFailure(exit)).toBe(true);
	if (Exit.isFailure(exit)) expect(Cause.hasDies(exit.cause)).toBe(true);
});

it("retains native clock transport rejection as a defect for session fail-stop", async () => {
	const cause = new Error("Clock transport closed");
	const clockFx = Effect.runSync(
		createElectronTickClockFx(() => ({
			readTickTimeFn: async () => {
				throw cause;
			},
		})),
	);
	const exit = await Effect.runPromiseExit(clockFx);
	expect(Exit.isFailure(exit)).toBe(true);
	if (Exit.isFailure(exit))
		expect(
			exit.cause.reasons.some(
				(reason) => Cause.isDieReason(reason) && reason.defect === cause,
			),
		).toBe(true);
});
