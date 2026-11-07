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
				phase: {
					remainingMs: 1_000,
					pulseSequence: 0,
				},
			},
			item: {
				...base.items[0].item,
				interval: [
					{
						uid: "phase",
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
			phase: {
				remainingMs: 100,
				pulseSequence: 1,
			},
		},
		revision: "terminal-revision",
		interactionSequence: 7,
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
						phase: {
							remainingMs: 5_000,
							pulseSequence: 0,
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
	expect(readItemDetailRemovalFn(transition, "another-instance")).toBeUndefined();
});
