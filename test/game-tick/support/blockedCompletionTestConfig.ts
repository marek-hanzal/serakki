import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { JobTestUids as U, createJobTestConfig } from "~test/production-job/support/jobTestConfig";

export const BlockedCompletionTestUids = {
	blocker: 201,
	ingot: 202,
	blockedForge: 203,
	freeForge: 204,
	blockedLine: 301,
	freeLine: 302,
} as const;
const B = BlockedCompletionTestUids;
const conditionsFn = (item: ItemSchema.Type, firstUid: number) =>
	item.conditions.map((condition, index) => ({
		...condition,
		uid: firstUid + index * 2,
		root:
			condition.root.type === "group"
				? {
						...condition.root,
						uid: firstUid + index * 2 + 1,
					}
				: condition.root,
	}));
export const createBlockedCompletionTestConfig = () => {
	const base = createJobTestConfig();
	const forge = base.items[U.forge];
	const line = forge.production!.lines[0];
	if (line === undefined) throw new Error("Expected producer line fixture.");

	return GameConfigSchema.parse({
		...base,
		counters: [],
		meta: {
			...base.meta,
		},
		items: {
			...base.items,
			[B.blocker]: {
				...base.items[U.tool],
				conditions: conditionsFn(base.items[U.tool], 5001),
				uid: B.blocker,
				title: "Blocker",
				description: "Occupies board delivery capacity.",
			},
			[B.ingot]: {
				...base.items[U.tool],
				conditions: conditionsFn(base.items[U.tool], 5101),
				uid: B.ingot,
				title: "Ingot",
				description: "Blocked forge outcome.",
			},
			[B.blockedForge]: {
				...forge,
				conditions: conditionsFn(forge, 5201),
				uid: B.blockedForge,
				title: "Blocked forge",
				description: "Cannot deliver while capacity is full.",
				production: {
					...forge.production,
					lines: [
						{
							...forge.production!.lines[0],
							...line,
							runWhile: 5201,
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
														itemUid: B.ingot,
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
							uid: B.blockedLine,
						},
					],
				},
			},
			[B.freeForge]: {
				...forge,
				conditions: conditionsFn(forge, 5301),
				uid: B.freeForge,
				title: "Free forge",
				description: "Completes without delivery placement.",

				production: {
					...forge.production,
					lines: [
						{
							...forge.production!.lines[0],
							...line,
							input: [],
							runWhile: undefined,
							outcome: {
								type: "sequence",
								outcome: [],
							},
							uid: B.freeLine,
						},
					],
				},
			},
		},
		groups: [],
	});
};
