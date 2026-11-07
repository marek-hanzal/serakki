import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { timeConditions } from "~test/condition/support/timeConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";

import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

export const blockedCompletionOwnerId = "runtime:blocked-forge";
export const freeCompletionOwnerId = "runtime:free-forge";

export const createBlockedCompletionTestConfig = () => {
	const base = createJobTestConfig(2);
	const forge = base.items.forge;
	const line = forge.production!.lines[0];
	if (line === undefined) throw new Error("Expected producer line fixture.");

	return GameConfigSchema.parse({
		...base,
		meta: {
			...base.meta,
		},
		items: {
			...base.items,
			blocker: {
				...timeConditions,
				...base.items.tool,
				uid: "blocker",
				title: "Blocker",
				description: "Occupies board delivery capacity.",
			},
			ingot: {
				...timeConditions,
				...base.items.tool,
				uid: "ingot",
				title: "Ingot",
				description: "Blocked forge outcome.",
			},
			blockedForge: {
				...timeConditions,
				...forge,
				uid: "blockedForge",
				title: "Blocked forge",
				description: "Cannot deliver while capacity is full.",
				production: {
					...forge.production,
					lines: [
						{
							...forge.production!.lines[0],
							...line,
							available: "condition:daytime",
							outcome: {
								type: "roll-set",
								sets: [
									{
										type: "roll",
										roll: [
											{
												chance: 1,
												outcome: [
													{
														subject: "item" as const,
														type: "item" as const,
														itemUid: "ingot",
														quantity: {
															min: 1,
															max: 1,
														},
														placement: "drop",
													},
												],
											},
										],
									},
								],
							},
							uid: "line:blocked-forge:run",
						},
					],
				},
			},
			freeForge: {
				...timeConditions,
				...forge,
				uid: "freeForge",
				title: "Free forge",
				description: "Completes without delivery placement.",

				production: {
					...forge.production,
					lines: [
						{
							...forge.production!.lines[0],
							...line,
							input: [],
							available: undefined,
							outcome: undefined,
							uid: "line:free-forge:run",
						},
					],
				},
			},
		},
	});
};

export const prepareBlockedCompletionRuntimeFx = Effect.fn("prepareBlockedCompletionRuntimeFx")(
	function* () {
		const blockedOwner = yield* spawnItemFx({
			id: blockedCompletionOwnerId,
			itemUid: "blockedForge",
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
		const freeOwner = yield* spawnItemFx({
			id: freeCompletionOwnerId,
			itemUid: "freeForge",
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				position: {
					x: 1,
					y: 0,
				},
			},
		});
		for (let index = 0; index < 3; index += 1) {
			yield* spawnItemFx({
				id: `runtime:blocked-water:${index}`,
				itemUid: "water",
				location: {
					scope: "board",
					space: readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					position: {
						x: index + 2,
						y: 0,
					},
				},
			});
		}
		yield* spawnItemFx({
			id: "runtime:blocked-tool",
			itemUid: "tool",
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				position: {
					x: 3,
					y: 1,
				},
			},
		});

		yield* startLineFx({
			ownerItemId: blockedOwner.id,
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "line:blocked-forge:run",
			}),
		});
		yield* startLineFx({
			ownerItemId: freeOwner.id,
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "line:free-forge:run",
			}),
		});

		let blockerIndex = 0;
		for (let y = 0; y < 2; y += 1) {
			for (let x = 0; x < 5; x += 1) {
				if (y === 0 && (x === 0 || x === 1)) continue;
				if (y === 1 && x === 3) continue;
				yield* spawnItemFx({
					id: `runtime:completion-blocker:${blockerIndex}`,
					itemUid: "blocker",
					location: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						position: {
							x,
							y,
						},
					},
				});
				blockerIndex += 1;
			}
		}
	},
);
