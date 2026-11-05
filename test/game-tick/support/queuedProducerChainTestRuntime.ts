import { BackgroundSimulationWindowMs } from "~/game-tick/constant/BackgroundSimulationWindowMs";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect } from "effect";

import { useGameFx } from "~test/support/useGameFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";

const simpleItem = (id: string) => ({
	...constantConditions,
	uid: id,
	title: id,
	description: id,
	ui: "simple-production" as const,
	trigger: "open",
	progress: "default",
	artwork: {
		scale: 0.8,
		materialUid: `artwork:${id}`,
	},
	lines: [],
});

const outcome = (itemId: string) => ({
	type: "roll-set",
	sets: [
		{
			type: "roll",
			...constantOutcomeConditions,
			roll: [
				{
					chance: 1 as const,
					outcome: [
						{
							subject: "item" as const,
							type: "item" as const,
							itemUid: itemId,
							quantity: {
								min: 1,
								max: 1,
							},
							placement: "drop" as const,
							...constantOutcomeConditions,
						},
					],
				},
			],
		},
	],
});

const materialInput = (itemId: string) => ({
	type: "materials" as const,
	query: {
		distance: "far",
		selector: {
			type: "item" as const,
			itemUid: itemId,
		},
	},
	quantity: 1,
	mode: "consume" as const,
});

const producer = ({
	id,
	input,
	outputItemId,
}: {
	id: string;
	input: ReturnType<typeof materialInput> | null;
	outputItemId: string;
}) => ({
	...constantConditions,
	uid: id,
	title: id,
	description: id,
	ui: "production" as const,
	trigger: "open",
	progress: "default",
	artwork: {
		scale: 0.8,
		materialUid: `artwork:${id}`,
	},
	lines: [
		{
			...constantLineConditions,
			uid: `line:${id}:run`,
			title: "Run",
			description: "Run",
			input:
				input === null
					? []
					: [
							input,
						],
			outcome: outcome(outputItemId),
		},
	],
	production: {
		maxQueueSize: 4,
		lines: [
			{
				uid: `line:${id}:run`,
				lineUid: `line:${id}:run`,
				runtimeMs: 100,
				default: false,
				ui: "default",
				show: "condition:always",
				hide: "condition:never",
			},
		],
	},
});

const config = GameConfigSchema.parse({
	materials: [
		"producerA",
		"producerB",
		"producerC",
		"raw",
		"intermediate",
		"final",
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
		id: "game:queued-producer-chain",
		title: "Queued producer chain",
		board: {
			width: 8,
			height: 3,
		},
	},
	start: {
		time: 720,
		currentSpaceUid: "home",
		initialSpaceUids: [
			"home",
		],
	},
	items: {
		producerA: producer({
			id: "producerA",
			input: null,
			outputItemId: "raw",
		}),
		producerB: producer({
			id: "producerB",
			input: materialInput("raw"),
			outputItemId: "intermediate",
		}),
		producerC: producer({
			id: "producerC",
			input: materialInput("intermediate"),
			outputItemId: "final",
		}),
		raw: simpleItem("raw"),
		intermediate: simpleItem("intermediate"),
		final: simpleItem("final"),
	},
	spaces: [
		{
			uid: "home",
			title: "home",
			width: 8,
			height: 3,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
		{
			uid: "remote",
			title: "remote",
			width: 8,
			height: 3,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
	],
});

export const owners = {
	A: {
		ownerItemId: "runtime:producer:A",
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: "line:producerA:run",
		}),
	},
	B: {
		ownerItemId: "runtime:producer:B",
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: "line:producerB:run",
		}),
	},
	C: {
		ownerItemId: "runtime:producer:C",
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: "line:producerC:run",
		}),
	},
} as const;

export const runChain = (
	order: ReadonlyArray<keyof typeof owners>,
	space = readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
) =>
	Effect.runSync(
		Effect.gen(function* () {
			for (const [index, key] of (
				[
					"A",
					"B",
					"C",
				] as const
			).entries()) {
				yield* spawnItemFx({
					id: owners[key].ownerItemId,
					itemUid: `producer${key}`,
					location: {
						scope: "board",
						space,
						position: {
							x: index * 2,
							y: 0,
						},
					},
				});
			}

			for (const key of order) {
				yield* enqueueLineFx(owners[key]);
			}

			const queued = yield* readRuntimeFx();
			let settledSteps = 0;
			for (; settledSteps < 100; settledSteps += 1) {
				yield* advanceRuntimeElapsedFx({
					elapsedMs: space === queued.currentSpace ? 100 : BackgroundSimulationWindowMs,
				});
				const settled = yield* readRuntimeFx();
				if (
					settled.jobs.length === 0 &&
					settled.jobQueue.length === 0 &&
					settled.items.every((item) => item.location.scope !== "delivery")
				) {
					break;
				}
			}
			return {
				queued,
				settledSteps,
				completed: yield* readRuntimeFx(),
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
