import { Cause, Effect, Exit } from "effect";
import { expect, it } from "vitest";

import { recoverExactCauseFailureFx } from "~/effect-cause/fx/recoverExactCauseFailureFx";

const failure = new Error("Typed rejection.");
const defect = new Error("Cleanup defect.");
const recoverFx = (cause: Cause.Cause<Error>) =>
	Effect.runPromiseExit(
		Effect.failCause(cause).pipe(
			Effect.catchCause((caught) =>
				recoverExactCauseFailureFx(caught, (error) => Effect.succeed(error.message)),
			),
		),
	);

// Studio's native project lifecycle, catalog and Build fold every Cause through this owner.
it("recovers only an isolated typed failure, kills a mixed Cause whole and re-raises interruption", async () => {
	expect(await recoverFx(Cause.fail(failure))).toEqual(Exit.succeed("Typed rejection."));

	const mixed = Cause.combine(
		Cause.combine(Cause.fail(failure), Cause.die(defect)),
		Cause.interrupt(601),
	);
	const fatal = await recoverFx(mixed);
	if (Exit.isSuccess(fatal)) throw new Error("A mixed Cause was recovered.");
	expect(fatal.cause.reasons).toHaveLength(1);
	const reason = fatal.cause.reasons[0];
	if (!Cause.isDieReason(reason) || !Cause.isCause(reason.defect))
		throw new Error("A mixed Cause was reduced to one reason.");
	expect(reason.defect.reasons.find(Cause.isFailReason)?.error).toBe(failure);
	expect(reason.defect.reasons.find(Cause.isDieReason)?.defect).toBe(defect);
	expect(reason.defect.reasons.some(Cause.isInterruptReason)).toBe(true);

	const interrupted = await recoverFx(Cause.interrupt(602));
	if (Exit.isSuccess(interrupted)) throw new Error("Interruption was recovered.");
	expect(Cause.hasInterruptsOnly(interrupted.cause)).toBe(true);
});
