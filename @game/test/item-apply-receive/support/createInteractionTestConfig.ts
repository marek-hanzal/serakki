import type { z } from "zod";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { StateItemSchema } from "~/game-persistence/schema/StateItemSchema";
import type { DropItemCommand } from "~test/item-interaction/type/DropItemCommand";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import { isMatching, P } from "ts-pattern";

export const InteractionTestUids = {
	source: 11,
	target: 12,
	result: 13,
	output: 14,
	outputA: 15,
	outputB: 16,
	blocker: 17,
	home: 101,
	room9: 102,
	room7: 103,
	cleared: 104,
	remote: 105,
	room2: 106,
	atmosphere: 201,
	sourceMaterial: 301,
	targetMaterial: 302,
	resultMaterial: 303,
	outputMaterial: 304,
	outputAMaterial: 305,
	outputBMaterial: 306,
	blockerMaterial: 307,
	sourceArtwork: 401,
	targetArtwork: 402,
	resultArtwork: 403,
	outputArtwork: 404,
	outputAArtwork: 405,
	outputBArtwork: 406,
	blockerArtwork: 407,
	hero: 408,
} as const;

/** These restore fixtures explicitly own roles below this issued prefix. */
export const interactionCheckpointFn = (
	state: z.infer<typeof StateSchema>,
): CheckpointSchema.Type => ({
	sequence: 0,
	identityCursor: 10000,
	random: [
		1,
		2,
		3,
		4,
	],
	state,
});

export namespace createInteractionTestConfig {
	export interface Binding {
		readonly rule: InteractionSchema.Type;
	}
}
export const exactDropCommandFn = (
	source: Pick<z.infer<typeof StateItemSchema>, "id" | "revision" | "location">,
	target: Pick<z.infer<typeof StateItemSchema>, "id" | "revision" | "location">,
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
	uid,
	title,
	materialUid,
	interactions,
}: {
	uid: number;
	title: string;
	materialUid: number;
	interactions?: readonly [
		InteractionSchema.Type,
		...InteractionSchema.Type[],
	];
}) => ({
	ui: "detail",
	trigger: "open",
	conditions: [],
	uid,
	title,
	description: title,
	artwork: {
		scale: 0.8,
		materialUid,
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
			createTestMaterial(
				InteractionTestUids.sourceMaterial,
				InteractionTestUids.sourceArtwork,
			),
			createTestMaterial(
				InteractionTestUids.targetMaterial,
				InteractionTestUids.targetArtwork,
			),
			createTestMaterial(
				InteractionTestUids.resultMaterial,
				InteractionTestUids.resultArtwork,
			),
			createTestMaterial(
				InteractionTestUids.outputMaterial,
				InteractionTestUids.outputArtwork,
			),
			createTestMaterial(
				InteractionTestUids.outputAMaterial,
				InteractionTestUids.outputAArtwork,
			),
			createTestMaterial(
				InteractionTestUids.outputBMaterial,
				InteractionTestUids.outputBArtwork,
			),
			createTestMaterial(
				InteractionTestUids.blockerMaterial,
				InteractionTestUids.blockerArtwork,
			),
		],
		atmospheres: [
			{
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
				uid: InteractionTestUids.atmosphere,
				title: "Default",
			},
		],
		cursors: {},
		resources: {
			hero: InteractionTestUids.hero,
		},
		meta: {
			id: "game:interactions-test",
			title: "Apply/Receive test",
			defaultSpaceSize: board,
		},
		start: {
			time: 720,
			currentSpaceUid: InteractionTestUids.home,
			initialSpaceUids: [
				InteractionTestUids.home,
			],
		},
		items: {
			[InteractionTestUids.source]: simpleItem({
				uid: InteractionTestUids.source,
				title: "source",
				materialUid: InteractionTestUids.sourceMaterial,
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
			[InteractionTestUids.target]: simpleItem({
				uid: InteractionTestUids.target,
				title: "target",
				materialUid: InteractionTestUids.targetMaterial,
			}),
			[InteractionTestUids.result]: simpleItem({
				uid: InteractionTestUids.result,
				title: "result",
				materialUid: InteractionTestUids.resultMaterial,
			}),
			[InteractionTestUids.output]: simpleItem({
				uid: InteractionTestUids.output,
				title: "output",
				materialUid: InteractionTestUids.outputMaterial,
			}),
			[InteractionTestUids.outputA]: simpleItem({
				uid: InteractionTestUids.outputA,
				title: "output:a",
				materialUid: InteractionTestUids.outputAMaterial,
			}),
			[InteractionTestUids.outputB]: simpleItem({
				uid: InteractionTestUids.outputB,
				title: "output:b",
				materialUid: InteractionTestUids.outputBMaterial,
			}),
			[InteractionTestUids.blocker]: simpleItem({
				uid: InteractionTestUids.blocker,
				title: "blocker",
				materialUid: InteractionTestUids.blockerMaterial,
			}),
		},
		spaces: [
			{
				uid: InteractionTestUids.home,
				title: "home",
				...board,
				atmosphereUid: InteractionTestUids.atmosphere,
				board: [],
			},
			{
				uid: InteractionTestUids.room9,
				title: "room-9",
				...board,
				atmosphereUid: InteractionTestUids.atmosphere,
				board: [],
			},
			{
				uid: InteractionTestUids.room7,
				title: "room-7",
				...board,
				atmosphereUid: InteractionTestUids.atmosphere,
				board: [],
			},
			{
				uid: InteractionTestUids.cleared,
				title: "cleared",
				...board,
				atmosphereUid: InteractionTestUids.atmosphere,
				board: [],
			},
			{
				uid: InteractionTestUids.remote,
				title: "remote",
				...board,
				atmosphereUid: InteractionTestUids.atmosphere,
				board: [],
			},
			{
				uid: InteractionTestUids.room2,
				title: "room-2",
				...board,
				atmosphereUid: InteractionTestUids.atmosphere,
				board: [],
			},
		],
	});

export const guaranteedInteractionOutput = ({
	itemUid = InteractionTestUids.output,
	placement = "drop",
	quantity = 1,
}: {
	itemUid?: number;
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
							itemUid: InteractionTestUids.outputA,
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
							itemUid: InteractionTestUids.outputB,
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
