import { DropItemTestUids as U } from "../support/dropItemFixture";
import { describe, expect, it } from "vitest";
import { Effect } from "effect";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { DropItemResultKind } from "~/item-interaction/constant/DropItemResultKind";
import { DropItemIgnoredReason } from "~/item-interaction/constant/DropItemIgnoredReason";
import { DropItemRejectedReason } from "~/item-interaction/constant/DropItemRejectedReason";

import { emptyLocation, occupiedLocation, run } from "../support/dropItemFixture";

describe("dropItemFx / stale and ignored identity", () => {
	it("ignores the same location without revising the item", () => {
		const result = run(
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					itemUid: U.water,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				});
				const outcome = yield* dropItemFx({
					kind: "exact",
					source: {
						itemId: source.id,
						revision: source.revision,
						location: source.location,
					},
					target: {
						kind: "slot",
						location: source.location,
						occupant: {
							itemId: source.id,
							revision: source.revision,
						},
					},
				});
				const runtime = yield* readRuntimeFx();
				return {
					outcome,
					runtime,
					source,
				};
			}),
		);

		expect(result.outcome).toEqual({
			kind: DropItemResultKind.Ignored,
			reason: DropItemIgnoredReason.SameLocation,
			itemId: result.source.id,
			location: result.source.location,
		});
		expect(result.runtime.items).toEqual([
			result.source,
		]);
	});
	it("rejects a stale source location instead of moving from a different live slot", () => {
		const result = run(
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					itemUid: U.water,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				});
				const outcome = yield* dropItemFx({
					kind: "exact",
					source: {
						itemId: source.id,
						revision: source.revision,
						location: occupiedLocation(source.location.space),
					},
					target: {
						kind: "slot",
						location: emptyLocation(source.location.space),
						occupant: null,
					},
				});
				const runtime = yield* readRuntimeFx();
				return {
					outcome,
					runtime,
					source,
				};
			}),
		);

		expect(result.outcome).toEqual({
			kind: DropItemResultKind.Reject,
			reason: DropItemRejectedReason.StaleSource,
			itemId: result.source.id,
		});
		expect(result.runtime.items).toEqual([
			result.source,
		]);
	});
	it("rejects a stale occupied target before swap", () => {
		const result = run(
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					itemUid: U.water,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				});
				const target = yield* spawnItemFx({
					itemUid: U.stone,
					spaceUid: U.home,
					position: {
						x: 1,
						y: 0,
					},
				});
				const outcome = yield* dropItemFx({
					kind: "exact",
					source: {
						itemId: source.id,
						revision: source.revision,
						location: source.location,
					},
					target: {
						kind: "slot",
						location: occupiedLocation(source.location.space),
						occupant: {
							itemId: target.id,
							revision: target.revision + 1,
						},
					},
				});
				return {
					outcome,
					runtime: yield* readRuntimeFx(),
					source,
					target,
				};
			}),
		);

		expect(result.outcome).toEqual({
			kind: DropItemResultKind.Reject,
			reason: DropItemRejectedReason.StaleTarget,
			itemId: result.source.id,
			targetItemId: result.target.id,
		});
		expect(result.runtime.items).toEqual([
			result.source,
			result.target,
		]);
	});
});
