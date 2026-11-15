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
				[6001]: {
					remainingMs: 1_000,
				},
			},
			item: {
				...base.items[0].item,
				interval: [
					{
						uid: 6001,
						intervalMs: 8000,
						type: "sequence",
						outcome: [],
					},
				],
			},
		},
	],
};
const owner = previous.items[0];

it("reads the whole terminal snapshot without reconstructing it from the previous commit", () => {
	const final = {
		...owner,
		schedule: {
			[6001]: {
				remainingMs: 100,
			},
		},
		revision: 9001,
		item: {
			...owner.item,
			description: "Final authored description",
		},
	};
	const transition = CommittedTransitionSchema.parse({
		sequence: 1,
		random: [
			1,
			2,
			3,
			4,
		],
		previousRuntime: {
			...previous,
			items: [
				{
					...owner,
					schedule: {
						[6001]: {
							remainingMs: 5_000,
						},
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
		],
	});
	expect(readItemDetailRemovalFn(transition, owner.id)).toMatchObject({
		snapshot: final,
	});
	expect(readItemDetailRemovalFn(transition, 999991)).toBeUndefined();
});
