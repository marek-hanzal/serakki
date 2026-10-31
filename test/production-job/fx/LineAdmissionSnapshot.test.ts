import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { Cause, Effect, Exit } from "effect";
import { describe, expect, it } from "vitest";

import type { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";
import type { ItemNotOnBoardError } from "~/item-location/error/ItemNotOnBoardError";
import type { ItemLineUseNotFoundError } from "~/item-definition/error/ItemLineUseNotFoundError";
import { createLineAdmissionSnapshotFx } from "~/production-job/fx/createLineAdmissionSnapshotFx";
import { readBoardItemLineFx } from "~/production-job/fx/readBoardItemLineFx";
import {
	board,
	deliveryFn,
	identityRuntimeFn,
	inputFn,
	itemFn,
	line,
	runtimeFn,
} from "./LineAdmissionSnapshot.test/fixture";

describe("line admission exact snapshot reads", () => {
	it("preserves first owner/line identity and canonical typed rejection precedence", () => {
		const { runtime, first, firstLine } = identityRuntimeFn();
		const snapshot = Effect.runSync(createLineAdmissionSnapshotFx(runtime));
		expect(
			Effect.runSync(
				snapshot.readItemFx({
					itemId: "owner",
					runtime,
				}),
			),
		).toBe(first);
		const resolved = Effect.runSync(
			snapshot.readLineFx({
				ownerItemId: "owner",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: line.uid,
				}),
				runtime,
			}),
		);
		expect(resolved.owner).toBe(first);
		expect(resolved.line).toMatchObject({
			title: firstLine.title,
			lineUid: firstLine.uid,
		});
		const cases = [
			{
				ownerItemId: "absent",
				_tag: "ItemNotFoundError",
			},
			{
				ownerItemId: "held-owner",
				_tag: "ItemNotOnBoardError",
			},
			{
				ownerItemId: "owner",
				_tag: "ItemLineUseNotFoundError",
			},
		];
		for (const { ownerItemId, _tag } of cases) {
			const props = {
				ownerItemId,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "missing",
				}),
				runtime,
			};
			for (const effect of [
				readBoardItemLineFx(props),
				snapshot.readLineFx(props),
			]) {
				expect(Effect.runSync(Effect.flip(effect))).toMatchObject({
					_tag,
					itemId: ownerItemId,
				});
			}
		}
	});

	it("keeps ordered exact delivery claims and refreshes them when hidden state changes", () => {
		const owner = itemFn("owner");
		const outbound = [
			deliveryFn("first", "owner"),
			deliveryFn("slot:1", "owner", line.uid, 1),
			deliveryFn("other-line", "owner", "other"),
			deliveryFn("other-owner", "other"),
			deliveryFn("last", "owner"),
		];
		const returning = itemFn("returning", {
			scope: "delivery",
			phase: "returning",
			generation: 0,
			remainingDurationMs: 100,
			origin: board,
			returnFrom: board,
		});
		const expired = {
			...itemFn("expired", inputFn("owner")),
			schedule: {
				remainingDurationMs: 0,
			},
		};
		const depleted = {
			...itemFn("depleted", inputFn("owner", "depleted-line")),
			remainingUnits: 0,
		};
		const runtime = runtimeFn([
			owner,
			...outbound,
			returning,
			expired,
			depleted,
		]);
		const snapshot = Effect.runSync(createLineAdmissionSnapshotFx(runtime));
		const props = {
			ownerItemId: owner.id,
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: line.uid,
			}),
			runtime,
		};
		expect(
			Effect.runSync(snapshot.readClaimsFx(props)).map(({ delivery }) => delivery.id),
		).toEqual([
			"first",
			"slot:1",
			"last",
		]);
		expect(
			Effect.runSync(
				snapshot.readClaimsFx({
					...props,
					inputIndex: 0,
				}),
			).map(({ delivery }) => delivery.id),
		).toEqual([
			"first",
			"last",
		]);
		expect(
			Effect.runSync(
				snapshot.readClaimsFx({
					...props,
					inputIndex: 1,
				}),
			).map(({ delivery }) => delivery.id),
		).toEqual([
			"slot:1",
		]);
		const fresh = runtimeFn([
			owner,
			deliveryFn("retargeted", "owner", "other"),
			depleted,
		]);
		const next = Effect.runSync(createLineAdmissionSnapshotFx(fresh));
		expect(
			Effect.runSync(
				next.readClaimsFx({
					...props,
					runtime: fresh,
				}),
			),
		).toEqual([]);
		expect(
			Effect.runSync(snapshot.readClaimsFx(props)).map(({ delivery }) => delivery.id),
		).toEqual([
			"first",
			"slot:1",
			"last",
		]);
	});

	it("rejects a different Runtime identity after every structural read is already cached", () => {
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
		Effect.runSync(snapshot.readClaimsFx(valid));
		const other = {
			...runtime,
		};
		const props = {
			...valid,
			runtime: other,
		};
		const effects: readonly Effect.Effect<
			unknown,
			ItemNotFoundError | ItemNotOnBoardError | ItemLineUseNotFoundError
		>[] = [
			snapshot.readItemFx({
				itemId: "owner",
				runtime: other,
			}),
			snapshot.readLineFx(props),
			snapshot.readClaimsFx(props),
		];
		for (const effect of effects) {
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
});
