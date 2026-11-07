import { Cause, Effect, Exit } from "effect";
import { expect, it } from "vitest";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { createLineAdmissionSnapshotFx } from "~/production-job/fx/createLineAdmissionSnapshotFx";
import { itemFn, line, runtimeFn } from "./LineAdmissionSnapshot.test/fixture";

it("rejects a different Runtime identity after structural reads are cached", () => {
	const runtime = runtimeFn([
		itemFn("owner"),
	]);
	const snapshot = Effect.runSync(createLineAdmissionSnapshotFx(runtime));
	const valid = {
		ownerItemId: "owner",
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: line.uid,
		}),
		runtime,
	};
	Effect.runSync(
		snapshot.readItemFx({
			itemId: "owner",
			runtime,
		}),
	);
	Effect.runSync(snapshot.readLineFx(valid));
	const other = {
		...runtime,
	};
	for (const effect of [
		snapshot
			.readItemFx({
				itemId: "owner",
				runtime: other,
			})
			.pipe(Effect.asVoid),
		snapshot
			.readLineFx({
				...valid,
				runtime: other,
			})
			.pipe(Effect.asVoid),
	]) {
		const exit = Effect.runSync(Effect.exit(effect));
		expect(Exit.isFailure(exit)).toBe(true);
		if (Exit.isFailure(exit)) {
			expect(Cause.hasDies(exit.cause)).toBe(true);
			expect(Cause.squash(exit.cause)).toMatchObject({
				message: "Line admission snapshot does not match Runtime.",
			});
		}
	}
});
