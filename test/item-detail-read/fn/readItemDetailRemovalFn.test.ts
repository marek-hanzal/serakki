import { expect, it } from "vitest";
import { readItemDetailRemovalFn } from "~/item-detail-read/fn/readItemDetailRemovalFn";
import { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { lineRunRuntime } from "~test/production-job/support/lineRunTestRuntime";

const base = lineRunRuntime({});
const previous = {
	...base,
	items: [
		{
			...base.items[0],
			schedule: {
				remainingDurationMs: 1_000,
			},
			item: {
				...base.items[0].item,
				lifetime: {
					durationMs: 8_000,
					lines: [],
				},
			},
		},
	],
};
const owner = previous.items[0];

it("reads the whole terminal snapshot without reconstructing it from the previous commit", () => {
	const final = {
		...owner,
		schedule: {
			remainingDurationMs: 0,
		},
		revision: "terminal-revision",
		mergeSequence: 7,
		item: {
			...owner.item,
			description: "Final authored description",
		},
	};
	const transition = CommittedTransitionSchema.parse({
		sequence: 1,
		previousRuntime: {
			...previous,
			items: [
				{
					...owner,
					schedule: {
						remainingDurationMs: 5_000,
					},
				},
			],
		},
		runtime: {
			...previous,
			items: [],
		},
		events: [
			{
				type: "item:removed",
				snapshot: final,
			},
			{
				type: "item:expired",
				itemId: owner.id,
				itemUid: owner.item.uid,
				location: owner.location,
			},
		],
	});
	expect(readItemDetailRemovalFn(transition, owner.id)).toMatchObject({
		snapshot: final,
		reason: "expired",
	});
	expect(readItemDetailRemovalFn(transition, "another-instance")).toBeUndefined();
});
