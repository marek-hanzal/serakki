export const InventoryMoveUids = {
	room: 107,
	walk: 801,
	targetInteraction: 601,
	portalInteraction: 602,
} as const;
const L = InventoryMoveUids;
import { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { InteractionTestUids as U } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { Effect } from "effect";
import { createInteractionTestConfig } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { tableFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";

const move = {
	type: "move",
} satisfies OutcomeSchema.Type;
export const output = {
	subject: "item" as const,
	type: "item",
	itemUid: U.output,
	quantity: {
		min: 1,
		max: 1,
	},
	placement: "drop",
} satisfies OutcomeSchema.Type;
const base = createInteractionTestConfig({
	board: {
		width: 2,
		height: 1,
	},
	rule: {
		uid: L.targetInteraction,
		on: "receive" as const,
		selector: {
			type: "item",
			itemUid: U.source,
		},
		dragged: InteractionBranchSchema.parse({
			type: "roll-set",
			sets: readOutcomeSetsFn(
				tableFn([
					{
						type: "space-reset",
						spaceUid: U.cleared,
						targetSpaceUid: U.cleared,
					},
					output,
				]),
			).map((set) => ({
				type: "roll",
				weight: 1,
				roll: [
					...readOutcomeRollsFn(set),
					{
						chance: 1,
						outcome: [
							{
								type: "item",
								subject: "self",
								placement: "drop",
							},
						],
					},
				],
			})),
		}),
		receiver: {
			type: "roll-set",
			sets: [
				{
					type: "roll",
					weight: 1,
					roll: [
						{
							chance: 1,
							outcome: [
								{
									type: "remove",
								},
							],
						},
					],
				},
			],
		},
	},
});
base.items[U.target].interactions = base.items[U.source].interactions;
delete base.items[U.source].interactions;

export const config = GameConfigSchema.parse({
	...base,
	start: {
		time: 720,
		currentSpaceUid: U.cleared,
		initialSpaceUids: [
			U.cleared,
		],
	},
	spaces: [
		...base.spaces.filter((space) => space.uid !== L.room && space.uid !== U.cleared),
		{
			atmosphereUid: U.atmosphere,
			uid: L.room,
			title: "Room",
			width: 2,
			height: 1,
			board: [
				{
					itemUid: U.target,
					x: 0,
					y: 0,
				},
			],
		},
		{
			atmosphereUid: U.atmosphere,
			uid: U.cleared,
			title: "Cleared",
			width: 2,
			height: 1,
			board: [],
		},
	],
	items: {
		...base.items,
		[U.source]: {
			...base.items[U.source],
			production: {
				lines: [
					{
						...ProductionLineSchema.parse({
							runtimeMs: 0,
							uid: L.walk,
							title: "Walk",
							input: [],
							outcome: tableFn([
								move,
								move,
							]),
						}),
						uid: L.walk,
						runtimeMs: 0,
						ui: "default",
					},
				],
			},
		},
		[U.blocker]: {
			...base.items[U.blocker],
			interactions: [
				{
					uid: L.portalInteraction,
					on: "receive" as const,
					selector: {
						type: "any",
					},
					dragged: {
						type: "roll-set",
						sets: [
							{
								type: "roll",
								weight: 1,
								roll: [
									{
										chance: 1,
										outcome: [
											{
												type: "item",
												subject: "self",
												placement: "drop",
												destination: {
													...{
														type: "inventory",
														spaceUid: L.room,
													},
													owner: "interaction-target",
												},
											},
										],
									},
								],
							},
						],
					},
				},
			],
		},
	},
});
export const setupFx = Effect.gen(function* () {
	const source = yield* spawnItemFx({
		itemUid: U.source,
		spaceUid: U.cleared,
		position: {
			x: 0,
			y: 0,
		},
	});
	const portal = yield* spawnItemFx({
		itemUid: U.blocker,
		spaceUid: U.cleared,
		position: {
			x: 1,
			y: 0,
		},
	});
	return {
		source,
		portal,
	};
});
