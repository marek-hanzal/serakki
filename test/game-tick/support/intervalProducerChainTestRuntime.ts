import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { timeConditions } from "~test/condition/support/timeConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect } from "effect";
import { useGameFx } from "~test/support/useGameFx";
import { startLineFx } from "~/production-job/fx/startLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";

export const ChainTestUids = {
	producerA: 11,
	producerB: 12,
	producerC: 13,
	raw: 14,
	intermediate: 15,
	final: 16,
	home: 21,
	remote: 22,
	atmosphere: 31,
	hero: 41,
	lineA: 101,
	lineB: 102,
	lineC: 103,
	autoB: 111,
	autoC: 112,
} as const;
const U = ChainTestUids;
const definitions = [
	{
		uid: U.producerA,
		title: "producerA",
	},
	{
		uid: U.producerB,
		title: "producerB",
	},
	{
		uid: U.producerC,
		title: "producerC",
	},
	{
		uid: U.raw,
		title: "raw",
	},
	{
		uid: U.intermediate,
		title: "intermediate",
	},
	{
		uid: U.final,
		title: "final",
	},
];
const simpleItem = ({ uid, title }: { uid: number; title: string }) => ({
	...timeConditions({
		daytime: 1000 + uid * 10,
		daytimeRuleSet: 1001 + uid * 10,
		nighttime: 1002 + uid * 10,
		nighttimeRuleSet: 1003 + uid * 10,
	}),
	uid,
	title,
	description: title,
	ui: "detail" as const,
	trigger: "open",
	artwork: {
		scale: 0.8,
		materialUid: uid + 40,
	},
});
const outcome = (itemUid: number) => ({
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
							itemUid,
							quantity: {
								min: 1,
								max: 1,
							},
							placement: "drop" as const,
						},
					],
				},
			],
		},
	],
});
const materialInput = (itemUid: number) => ({
	type: "materials" as const,
	query: {
		distance: "far",
		selector: {
			type: "item" as const,
			itemUid,
		},
	},
	quantity: 1,
});
const producer = ({
	uid,
	title,
	lineUid,
	intervalUid,
	input,
	outputItemUid,
}: {
	uid: number;
	title: string;
	lineUid: number;
	intervalUid?: number;
	input: ReturnType<typeof materialInput> | null;
	outputItemUid: number;
}) => ({
	...simpleItem({
		uid,
		title,
	}),
	ui: "production" as const,
	...(input === null
		? {}
		: {
				interval: [
					{
						uid: intervalUid,
						intervalMs: 100,
						type: "sequence",
						outcome: [
							{
								type: "order",
								target: {
									type: "self",
								},
								productionUid: lineUid,
							},
						],
					},
				],
			}),
	production: {
		lines: [
			{
				uid: lineUid,
				title: "Run",
				description: "Run",
				input:
					input === null
						? []
						: [
								input,
							],
				outcome: outcome(outputItemUid),
				runtimeMs: 100,
				ui: "default",
			},
		],
	},
});
const config = GameConfigSchema.parse({
	groups: [],
	counters: [],
	materials: definitions.map(({ uid, title }) =>
		createTestMaterial(uid + 40, uid + 60, `artwork:${title}`),
	),
	atmospheres: [
		{
			uid: U.atmosphere,
			title: "Default",
			lighting: {
				shadowCapacity: 1,
				phases: [],
			},
		},
	],
	cursors: {},
	resources: {
		hero: U.hero,
	},
	meta: {
		id: "game:interval-producer-chain",
		title: "Queued producer chain",
		defaultSpaceSize: {
			width: 8,
			height: 3,
		},
	},
	start: {
		time: 720,
		currentSpaceUid: U.home,
		initialSpaceUids: [
			U.home,
		],
	},
	items: {
		[U.producerA]: producer({
			uid: U.producerA,
			title: "producerA",
			lineUid: U.lineA,
			input: null,
			outputItemUid: U.raw,
		}),
		[U.producerB]: producer({
			uid: U.producerB,
			title: "producerB",
			lineUid: U.lineB,
			intervalUid: U.autoB,
			input: materialInput(U.raw),
			outputItemUid: U.intermediate,
		}),
		[U.producerC]: producer({
			uid: U.producerC,
			title: "producerC",
			lineUid: U.lineC,
			intervalUid: U.autoC,
			input: materialInput(U.intermediate),
			outputItemUid: U.final,
		}),
		[U.raw]: simpleItem({
			uid: U.raw,
			title: "raw",
		}),
		[U.intermediate]: simpleItem({
			uid: U.intermediate,
			title: "intermediate",
		}),
		[U.final]: simpleItem({
			uid: U.final,
			title: "final",
		}),
	},
	spaces: [
		{
			uid: U.home,
			title: "home",
		},
		{
			uid: U.remote,
			title: "remote",
		},
	].map(({ uid, title }) => ({
		uid,
		title,
		width: 8,
		height: 3,
		atmosphereUid: U.atmosphere,
		board: [],
	})),
});
export const runChain = (spaceUid: number = U.home) =>
	Effect.runSync(
		Effect.gen(function* () {
			const owners = yield* Effect.forEach(
				[
					U.producerA,
					U.producerB,
					U.producerC,
				],
				(itemUid, index) =>
					spawnItemFx({
						itemUid,
						spaceUid,
						position: {
							x: index * 2,
							y: 0,
						},
					}),
			);
			yield* startLineFx({
				ownerItemId: owners[0].id,
				productionUid: U.lineA,
			});
			const initial = yield* readRuntimeFx();
			let settledSteps = 0;
			for (; settledSteps < 100; settledSteps++) {
				yield* advanceRuntimeElapsedFx({
					elapsedMs: SimulationStepMs,
				});
				const settled = yield* readRuntimeFx();
				if (
					settled.jobs.length === 0 &&
					settled.items.some(({ item }) => item.uid === U.final)
				)
					break;
			}
			return {
				initial,
				settledSteps,
				completed: yield* readRuntimeFx(),
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
