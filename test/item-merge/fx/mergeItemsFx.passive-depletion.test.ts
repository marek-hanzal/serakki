import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	constantConditions,
	constantLineConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";

import { createMergeTestConfig } from "~test/item-merge/support/createMergeTestConfig";
import { useGameFx } from "~test/support/useGameFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";

const board = (x: number) => ({
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x,
		y: 0,
	},
});
const runDepletion = (blockReturn = false) => {
	const base = createMergeTestConfig({
		board: {
			width: 2,
			height: 1,
		},
		sourceUnits: {
			amount: 1,
		},
		rule: {
			target: {
				type: "item",
				itemUid: "target",
			},
			action: "spend",
			effect: "keep",
		},
	});
	const config = GameConfigSchema.parse({
		...constantConditions,
		...base,
		meta: {
			...base.meta,
		},
		items: {
			...base.items,
			output: {
				...base.items.output,
			},
			source: {
				...base.items.source,
				lines: [
					{
						...constantLineConditions,
						uid: "line",
						title: "Line",
						description: "Buffered material",
						input: [
							{
								type: "materials",
								query: {
									distance: "far" as const,
									selector: {
										type: "item",
										itemUid: "output",
									},
								},
								quantity: {
									min: 1,
									max: 1,
								},
								mode: "reserve",
							},
						],
					},
					...base.items.source.lines,
				],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: "line",
							lineUid: "line",
							runtimeMs: 1000,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
			},
		},
	});
	if (blockReturn) {
		const line = config.items.source.lines[0]!;
		line.input.push({
			...line.input[0]!,
		});
	}
	const state = StateSchema.parse({
		cheats: {
			enabled: false,
			everEnabled: false,
			speedUpGameplay: false,
		},
		time: 720,
		currentSpace: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		spaceUidByInstance: {
			[readSpaceInstanceIdFn({
				spaceUid: "home",
			})]: "home",
		},
		items: [
			{
				id: "source",
				itemUid: "source",

				location: board(0),
			},
			{
				id: "target",
				itemUid: "target",

				location: board(1),
			},
			{
				id: "material",
				itemUid: "output",

				location: {
					scope: "input",
					ownerItemId: "source",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line",
					}),
					inputIndex: 0,
				},
			},
		],
		jobs: [],
		jobQueue: [],
	});
	if (blockReturn)
		state.items.push({
			id: "material:second",
			itemUid: "output",

			location: {
				scope: "input",
				ownerItemId: "source",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line",
				}),
				inputIndex: 1,
			},
		});
	return Effect.runSync(
		Effect.gen(function* () {
			const transitions = yield* CommittedTransitionsFx;
			const before = yield* transitions.read;
			const current = before.runtime.items.find((item) => item.id === "source")!;
			const target = before.runtime.items.find((item) => item.id === "target")!;
			if (current.location.scope !== "board") throw new Error("Expected a grid source.");
			const drop = yield* dropItemFx({
				sourceItemId: current.id,
				sourceRevision: current.revision,
				sourceLocation: current.location,
				target: {
					kind: "slot",
					location: board(1),
					occupant: {
						itemId: target.id,
						revision: target.revision,
					},
				},
			});
			return {
				before,
				after: yield* transitions.read,
				drop,
			};
		}).pipe(
			useGameFx({
				config,
				state,
			}),
		),
	);
};

it.each([
	"board",
] as const)("returns buffered material from the source's physical %s origin", () => {
	const { after, drop } = runDepletion();
	expect(drop.kind).toBe("merge");
	expect(after.runtime.items).toHaveLength(2);
	expect(after.runtime.items.find((item) => item.id === "source")).toBeUndefined();
	expect(after.runtime.items.find((item) => item.item.uid === "output")).toMatchObject({
		location: {
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			position: {
				x: 0,
				y: 0,
			},
		},
	});
	expect(after.events).toContainEqual(
		expect.objectContaining({
			type: "item:disappeared",
			itemUid: "source",
		}),
	);
});
it("consumes a blocked Unit reaction without partially removing or returning its buffered Items", () => {
	const { before, after, drop } = runDepletion(true);
	expect(drop.kind).toBe("merge");
	expect(after.runtime.items.find((item) => item.id === "source")?.remainingUnits).toBe(0);
	expect(after.runtime.items.filter((item) => item.location.scope === "input")).toEqual(
		before.runtime.items.filter((item) => item.location.scope === "input"),
	);
	expect(after.runtime.jobs).toEqual([]);
	expect(after.runtime.jobQueue).toEqual([]);
	expect(after.events.some((event) => event.type === "item:removed")).toBe(false);
});
