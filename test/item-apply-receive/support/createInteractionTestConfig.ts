import type { LineSchema } from "~/production-line/schema/LineSchema";
import {
	constantConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { OutcomeRollSetSchema } from "~/outcome/schema/OutcomeRollSetSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { isMatching, P } from "ts-pattern";

export namespace createInteractionTestConfig {
	export interface Binding {
		readonly rule: InteractionSchema.Type;
		readonly lines: readonly LineSchema.Type[];
	}
}

const simpleItem = ({
	id,
	interactions,
	lines = [],
}: {
	id: string;
	lines?: readonly LineSchema.Type[];
	interactions?: readonly [
		InteractionSchema.Type,
		...InteractionSchema.Type[],
	];
}) => ({
	ui: "simple-production",
	trigger: "open",
	...constantConditions,
	lines,
	uid: id,
	progress: "default",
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
	lines = [],
}: {
	lines?: readonly LineSchema.Type[];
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
					type: "off",
					maxBrightness: 0.9,
					shadowCapacity: 1,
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
			board,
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
				lines,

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
} = {}): OutcomeRollSetSchema.Type => ({
	type: "roll-set",
	sets: [
		{
			type: "roll",
			weight: 1,
			...constantOutcomeConditions,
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
							...constantOutcomeConditions,
						},
					],
				},
			],
		},
	],
});

export const weightedInteractionOutput = (): OutcomeRollSetSchema.Type => ({
	type: "roll-set",
	sets: [
		{
			type: "roll",
			weight: 1,
			...constantOutcomeConditions,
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
							...constantOutcomeConditions,
						},
					],
				},
			],
		},
		{
			type: "roll",
			weight: 1,
			...constantOutcomeConditions,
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
							...constantOutcomeConditions,
						},
					],
				},
			],
		},
	],
});
