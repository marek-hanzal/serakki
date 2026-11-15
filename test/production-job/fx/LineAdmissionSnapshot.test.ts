import { Cause, Effect, Exit } from "effect";
import { expect, it } from "vitest";
import { createLineAdmissionSnapshotFx } from "~/production-job/fx/createLineAdmissionSnapshotFx";
import {
	LineSnapshotRuntimeIds as R,
	itemFn,
	line,
	runtimeFn,
} from "./LineAdmissionSnapshot.test/fixture";

it("rejects a different Runtime identity after structural reads are cached", () => {
	const runtime = runtimeFn([
		itemFn(R.owner),
	]);
	const snapshot = Effect.runSync(createLineAdmissionSnapshotFx(runtime));
	const valid = {
		ownerItemId: R.owner,
		productionUid: line.uid,
		runtime,
	};
	Effect.runSync(snapshot.readLineFx(valid));
	const exit = Effect.runSync(
		Effect.exit(
			snapshot.readLineFx({
				...valid,
				runtime: {
					...runtime,
				},
			}),
		),
	);
	expect(Exit.isFailure(exit)).toBe(true);
	if (Exit.isFailure(exit)) {
		expect(Cause.hasDies(exit.cause)).toBe(true);
		expect(Cause.squash(exit.cause)).toMatchObject({
			message: "Line admission snapshot does not match Runtime.",
		});
	}
});
