import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	constantConditions,
	constantLineConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { resolveJobRunnableFx } from "~/production-job/fx/resolveJobRunnableFx";
import { resolveJobsStepRunnableFx } from "~/production-job/fx/resolveJobsStepRunnableFx";
import { selectLineFx } from "~/production-line/fx/selectLineFx";
import { readItemPhysicalContextFx } from "~/item-location/fx/readItemPhysicalContextFx";
import { queryFx } from "~/item-query/fx/queryFx";

vi.mock("~/item-query/fx/queryFx", async (importOriginal) => {
	const actual = await importOriginal<typeof import("~/item-query/fx/queryFx")>();
	return {
		...actual,
		queryFx: vi.fn(actual.queryFx),
	};
});
const facts = [
	{
		type: "exists",
		not: false,
		query: {
			distance: "self",
			selector: {
				type: "item",
				itemUid: "owner",
			},
		},
	},
];
const config = GameConfigSchema.parse({
	materials: [
		"owner-art",
	].map((uid) => createTestMaterial(uid, uid)),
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
		id: "live-rules",
		title: "Live rules",
		board: {
			width: 2,
			height: 1,
		},
	},
	spaces: [
		{
			atmosphereUid: "atmosphere:default",
			uid: "start",
			title: "Start",
			width: 2,
			height: 1,
			board: [],
		},
	],
	start: {
		time: 720,
		currentSpaceUid: "start",
		initialSpaceUids: [
			"start",
		],
	},
	items: {
		owner: {
			ui: "simple-production",
			trigger: "open",
			uid: "owner",
			progress: "default",
			title: "Owner",
			description: "Owner",
			artwork: {
				scale: 1,
				materialUid: "owner-art",
			},
			lines: [
				{
					...constantLineConditions,
					uid: "work",
					title: "Work",
					input: [],
				},
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "work",
						lineUid: "work",
						runtimeMs: 5000,
						default: false,
						ui: "default",
						show: "condition:visibility",
						hide: "condition:never",
						influences: [
							"influence:duration",
						],
					},
				],
			},
			...constantConditions,
			ruleSets: [
				...constantConditions.ruleSets,
				{
					uid: "ruleset:visibility",
					title: "Visibility",
					rules: facts,
				},
			],
			conditions: [
				...constantConditions.conditions,
				{
					uid: "condition:visibility",
					title: "Visibility",
					ruleSets: [
						{
							ruleSetUid: "ruleset:visibility",
							not: false,
						},
					],
				},
			],
			influences: [
				{
					uid: "influence:duration",
					title: "Conditional duration",
					conditionUid: "condition:visibility",
					modifier: {
						type: "duration-multiplier",
						multiplier: 0.5,
					},
				},
			],
		},
	},
});
it("keeps visibility and Influence queries outside active-job and trigger availability while retaining captured duration", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* spawnItemFx({
				id: "owner",
				itemUid: "owner",
				location: {
					scope: "board",
					space: readSpaceInstanceIdFn({
						spaceUid: "start",
					}),
					position: {
						x: 0,
						y: 0,
					},
				},
			});
			yield* enqueueLineFx({
				ownerItemId: "owner",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "work",
				}),
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const runtime = yield* readRuntimeFx();
			vi.mocked(queryFx).mockClear();
			const runnable = yield* resolveJobRunnableFx({
				job: runtime.jobs[0],
				runtime,
			});
			const batch = yield* resolveJobsStepRunnableFx({
				jobs: runtime.jobs,
				runtime,
			});
			const selected = yield* selectLineFx({
				definitions: config.items.owner,
				lines: runtime.items[0].item.lines.map((line) => ({
					line,
					weight: 1,
				})),
				subjectItemId: runtime.items[0].id,
				origin: (yield* readItemPhysicalContextFx({
					item: runtime.items[0],
					runtime,
				})).origin,
				runtime,
				randomSeed: "eligibility-only",
			});
			return {
				selected: selected?.uid,
				runnable,
				batchRunnable: batch.get(runtime.jobs[0].id),
				conditionCalls: vi.mocked(queryFx).mock.calls.length,
				duration: runtime.jobs[0].durationMs,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result).toEqual({
		selected: "work",
		runnable: true,
		batchRunnable: true,
		conditionCalls: 0,
		duration: 2500,
	});
});
