import type { LineSchema } from "~/production-line/schema/LineSchema";
import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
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
	withMoves = false,
}: {
	withMoves?: boolean;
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
	...(withMoves
		? {
				moves: [
					{
						uid: "wander",
						title: "Wander",
						weight: 1,
						...constantLineConditions,
					},
				],
			}
		: {}),
});

export const createInteractionTestConfig = ({
	board = {
		width: 4,
		height: 2,
	},
	rule,
	lines = [],
	withMoves = false,
}: {
	withMoves?: boolean;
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
				withMoves,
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
				withMoves,
			}),
			result: simpleItem({
				id: "result",
				withMoves,
			}),
			output: simpleItem({
				id: "output",
				withMoves,
			}),
			"output:a": simpleItem({
				id: "output:a",
				withMoves,
			}),
			"output:b": simpleItem({
				id: "output:b",
				withMoves,
			}),
			blocker: simpleItem({
				id: "blocker",
				withMoves,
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
} = {}): OutcomeTableSchema.Type => [
	{
		weight: 1,
		...constantOutcomeConditions,
		roll: [
			{
				type: "guaranteed",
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
];

export const weightedInteractionOutput = (): OutcomeTableSchema.Type => [
	{
		weight: 1,
		...constantOutcomeConditions,
		roll: [
			{
				type: "guaranteed",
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
		weight: 1,
		...constantOutcomeConditions,
		roll: [
			{
				type: "guaranteed",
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
];
