import { timeConditions } from "~test/condition/support/timeConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { DropItemCommand } from "~/item-interaction/type/DropItemCommand";
import { isMatching, P } from "ts-pattern";

export namespace createInteractionTestConfig {
	export interface Binding {
		readonly rule: InteractionSchema.Type;
	}
}

export const exactDropCommandFn = (
	source: Pick<RuntimeItemSchema.Type, "id" | "revision" | "location">,
	target: Pick<RuntimeItemSchema.Type, "id" | "revision" | "location">,
) =>
	({
		kind: "exact",
		source: {
			itemId: source.id,
			revision: source.revision,
			location: source.location,
		},
		target: {
			kind: "slot",
			location: target.location,
			occupant: {
				itemId: target.id,
				revision: target.revision,
			},
		},
	}) satisfies DropItemCommand;

const simpleItem = ({
	id,
	interactions,
}: {
	id: string;
	interactions?: readonly [
		InteractionSchema.Type,
		...InteractionSchema.Type[],
	];
}) => ({
	ui: "detail",
	trigger: "open",
	...timeConditions,
	uid: id,
	title: id,
	description: id,
	artwork: {
		scale: 0.8,
		materialUid: `artwork:${id}`,
	},
	interactions,
});

export const createInteractionTestConfig = ({
	board = {
		width: 4,
		height: 2,
	},
	rule,
}: {
	board?: {
		width: number;
		height: number;
	};
	rule:
		| InteractionSchema.Type
		| readonly [
				InteractionSchema.Type,
				...InteractionSchema.Type[],
		  ];
}) =>
	GameConfigSchema.parse({
		groups: [],
		counters: [],
		materials: [
			"source",
			"target",
			"result",
			"output",
			"output:a",
			"output:b",
			"blocker",
		].map((uid) => createTestMaterial(`artwork:${uid}`, `artwork:${uid}`)),
		atmospheres: [
			{
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
				uid: "atmosphere:default",
				title: "Default",
			},
		],
		cursors: {},
		resources: {
			hero: "hero",
		},
		meta: {
			id: "game:interactions-test",
			title: "Apply/Receive test",
			defaultSpaceSize: board,
		},
		start: {
			time: 720,
			currentSpaceUid: "home",
			initialSpaceUids: [
				"home",
			],
		},
		items: {
			source: simpleItem({
				id: "source",

				interactions: isMatching(
					{
						on: P._,
					},
					rule,
				)
					? [
							rule,
						]
					: [
							...rule,
						],
			}),
			target: simpleItem({
				id: "target",
			}),
			result: simpleItem({
				id: "result",
			}),
			output: simpleItem({
				id: "output",
			}),
			"output:a": simpleItem({
				id: "output:a",
			}),
			"output:b": simpleItem({
				id: "output:b",
			}),
			blocker: simpleItem({
				id: "blocker",
			}),
		},
		spaces: [
			{
				uid: "home",
				title: "home",
				width: board.width,
				height: board.height,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
			{
				uid: "room-9",
				title: "room-9",
				width: board.width,
				height: board.height,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
			{
				uid: "room-7",
				title: "room-7",
				width: board.width,
				height: board.height,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
			{
				uid: "cleared",
				title: "cleared",
				width: board.width,
				height: board.height,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
			{
				uid: "remote",
				title: "remote",
				width: board.width,
				height: board.height,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
			{
				uid: "room-2",
				title: "room-2",
				width: board.width,
				height: board.height,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
		],
	});

export const guaranteedInteractionOutput = ({
	itemUid = "output",
	placement = "drop",
	quantity = 1,
}: {
	itemUid?: string;
	placement?: "drop" | "random";
	quantity?: number;
} = {}): Extract<
	InteractionBranchSchema.Type,
	{
		type: "roll-set";
	}
> => ({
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
							subject: "item" as const,
							type: "item" as const,
							itemUid,
							placement,
							quantity: {
								min: quantity,
								max: quantity,
							},
						},
					],
				},
			],
		},
	],
});

export const weightedInteractionOutput = (): Extract<
	InteractionBranchSchema.Type,
	{
		type: "roll-set";
	}
> => ({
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
							subject: "item" as const,
							type: "item" as const,
							itemUid: "output:a",
							placement: "drop",
							quantity: {
								min: 2,
								max: 2,
							},
						},
					],
				},
			],
		},
		{
			type: "roll",
			weight: 1,
			roll: [
				{
					chance: 1,
					outcome: [
						{
							subject: "item" as const,
							type: "item" as const,
							itemUid: "output:b",
							placement: "drop",
							quantity: {
								min: 2,
								max: 2,
							},
						},
					],
				},
			],
		},
	],
});
