import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import type { MergeSchema } from "~/item-merge/schema/MergeSchema";
import type { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import type { UnitsSchema } from "~/item-definition/schema/UnitsSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { isMatching, P } from "ts-pattern";
import type { z } from "zod";

const simpleItem = ({
	units,
	terminationOutcome,
	id,
	merge,
}: {
	units?: z.input<UnitsSchema>;
	terminationOutcome?: OutcomeTableSchema.Type;
	id: string;
	merge?: readonly [
		MergeSchema.Type,
		...MergeSchema.Type[],
	];
}) => ({
	lines:
		terminationOutcome === undefined && units === undefined
			? []
			: [
					{
						...constantLineConditions,
						uid: `termination:${id}`,
						title: "Termination",

						input: [],
						outcome: (
							terminationOutcome ?? [
								{
									weight: 1,
									...constantOutcomeConditions,
									roll: [],
								},
							]
						).map((set) => ({
							...set,
							roll: [
								{
									type: "guaranteed",
									outcome: [
										{
											type: "remove",
											...constantOutcomeConditions,
										},
									],
								},
								...set.roll,
							],
						})),
					},
				],

	uid: id,
	progress: "default",
	title: id,
	description: id,
	units:
		units === undefined
			? undefined
			: {
					...units,
					lines: units.lines ?? [
						{
							lineUid: `termination:${id}`,
							weight: 1,
						},
					],
				},
	artwork: {
		scale: 0.8,
		materialUid: `artwork:${id}`,
	},
	merge,
});

export const createMergeTestConfig = ({
	board = {
		width: 4,
		height: 2,
	},
	rule,
	sourceUnits,
	targetUnits,
	sourceTerminationOutcome,
	targetTerminationOutcome,
}: {
	board?: {
		width: number;
		height: number;
	};
	rule:
		| MergeSchema.Type
		| readonly [
				MergeSchema.Type,
				...MergeSchema.Type[],
		  ];
	sourceUnits?: z.input<UnitsSchema>;
	targetUnits?: z.input<UnitsSchema>;
	sourceTerminationOutcome?: OutcomeTableSchema.Type;
	targetTerminationOutcome?: OutcomeTableSchema.Type;
}) =>
	GameConfigSchema.parse({
		...constantConditions,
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
			id: "game:merge-test",
			title: "Merge test",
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
				units: sourceUnits,
				terminationOutcome: sourceTerminationOutcome,
				id: "source",

				merge: isMatching(
					{
						effect: P._,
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
				units: targetUnits,
				terminationOutcome: targetTerminationOutcome,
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

export const guaranteedMergeOutput = ({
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

export const weightedMergeOutput = (): OutcomeTableSchema.Type => [
	{
		weight: 1,
		...constantOutcomeConditions,
		roll: [
			{
				type: "guaranteed",
				outcome: [
					{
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
