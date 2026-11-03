import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { describe, expect, it } from "vitest";

import {
	groupedRuntimeFn,
	validRuntimeFn,
} from "./checkRuntimeInputLocationsFn.groups.test/fixtures";
import { checkRuntimeInputLocationsFn } from "~/production-input/fn/checkRuntimeInputLocationsFn";
import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";
import { indexRuntimeValidationItemsFn } from "~/game-runtime/fn/indexRuntimeValidationItemsFn";

describe("input-buffer snapshot grouping", () => {
	it("does not reuse a prior candidate's owner definition when its identity survives", () => {
		const runtime = validRuntimeFn(1);
		const itemIndex = indexRuntimeValidationItemsFn(runtime);
		const changed = {
			...runtime,
			items: runtime.items.map((item) =>
				item.location.scope === "board"
					? {
							...item,
							item: {
								...item.item,
								production: undefined,
							},
						}
					: item,
			),
		};
		expect(
			checkRuntimeInputLocationsFn({
				runtime,
				itemIndex,
			}),
		).toEqual([]);
		expect(
			checkRuntimeInputLocationsFn({
				runtime: changed,
				itemIndex,
			}),
		).toEqual([
			{
				type: RuntimeCheckIssueEnumSchema.enum.InputLineMissing,
				itemId: runtime.items[1].id,
				location: runtime.items[1].location,
			},
		]);
	});

	it("preserves exact owner/line/slot identity and first valid location order on immutable snapshots", () => {
		const runtime = groupedRuntimeFn();
		for (const item of runtime.items) {
			Object.freeze(item.location);
			Object.freeze(item);
		}
		Object.freeze(runtime.items);
		Object.freeze(runtime.jobs);
		Object.freeze(runtime);
		const groups = [
			{
				ownerItemId: "a|b",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "c",
				}),
				inputIndex: 0,
				itemIds: [
					"a:first",
					"a:second",
				],
			},
			{
				ownerItemId: "a",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "b|c",
				}),
				inputIndex: 0,
				itemIds: [
					"b:first",
					"b:second",
				],
			},
			{
				ownerItemId: "a|b",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "c",
				}),
				inputIndex: 1,
				itemIds: [
					"slot:first",
					"slot:second",
				],
			},
		];
		const capacityIssues = groups.map((group) => ({
			...group,
			storedQuantity: 2,
			requiredQuantity: 1,
			type: RuntimeCheckIssueEnumSchema.enum.InputCapacityExceeded,
		}));
		expect(
			checkRuntimeInputLocationsFn({
				runtime,
			}),
		).toEqual([
			...capacityIssues,
			{
				...groups[0],
				type: RuntimeCheckIssueEnumSchema.enum.LineInputClosed,
			},
			{
				...groups[2],
				type: RuntimeCheckIssueEnumSchema.enum.LineInputClosed,
			},
		]);
		// A later snapshot must re-read line closure instead of retaining the prior decision.
		expect(
			checkRuntimeInputLocationsFn({
				runtime: {
					...runtime,
					jobs: [],
				},
			}),
		).toEqual(capacityIssues);
	});

	it("bounds owner lookup and grouping work for many distinct valid input locations", () => {
		let reads = 0;
		let collectionReads = 0;
		const runtime = validRuntimeFn(150);
		for (const item of runtime.items) {
			if (item.location.scope !== "input") continue;
			item.location = new Proxy(item.location, {
				get(target, key, receiver) {
					if (key === "ownerItemId" || key === "executionUid" || key === "inputIndex")
						reads++;
					return Reflect.get(target, key, receiver);
				},
			});
		}
		runtime.items = new Proxy(runtime.items, {
			get(target, key, receiver) {
				if (typeof key === "string" && /^\d+$/.test(key)) collectionReads++;
				return Reflect.get(target, key, receiver);
			},
		});
		expect(
			checkRuntimeInputLocationsFn({
				runtime,
			}),
		).toEqual([]);
		expect(reads).toBeLessThanOrEqual(20 * 150);
		expect(collectionReads).toBeLessThanOrEqual(4 * 150 * 2);
	});
});
