import { timeConditions } from "~test/condition/support/timeConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { startLineFx as startProductionLineFx } from "~/production-job/fx/startLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { readJobRunBlockersFx } from "~/production-job/fx/readJobRunBlockersFx";
import { resolveJobsStepRunnableFx } from "~/production-job/fx/resolveJobsStepRunnableFx";
import { queryFx } from "~/item-query/fx/queryFx";

vi.mock("~/item-query/fx/queryFx", async (importOriginal) => {
	const actual = await importOriginal<typeof import("~/item-query/fx/queryFx")>();
	return {
		...actual,
		queryFx: vi.fn(actual.queryFx),
	};
});
const Uids = {
	owner: 101,
	start: 201,
	atmosphere: 301,
	artwork: 401,
	hero: 402,
	material: 501,
	work: 601,
	visibility: 1005,
	visibilityGroup: 1006,
	daytime: 1001,
	daytimeRuleSet: 1002,
	nighttime: 1003,
	nighttimeRuleSet: 1004,
} as const;

const facts = [
	{
		type: "range",
		min: 1,
		not: false,
		query: {
			distance: "self",
			selector: {
				type: "item",
				itemUid: Uids.owner,
			},
		},
	},
];
const config = GameConfigSchema.parse({
	groups: [],
	counters: [],
	materials: [
		createTestMaterial(Uids.material, Uids.artwork),
	],
	atmospheres: [
		{
			lighting: {
				shadowCapacity: 1,
				phases: [],
			},
			uid: Uids.atmosphere,
			title: "Default",
		},
	],
	cursors: {},
	resources: {
		hero: Uids.hero,
	},
	meta: {
		id: "live-rules",
		title: "Live rules",
		defaultSpaceSize: {
			width: 2,
			height: 1,
		},
	},
	spaces: [
		{
			atmosphereUid: Uids.atmosphere,
			uid: Uids.start,
			title: "Start",
			width: 2,
			height: 1,
			board: [],
		},
	],
	start: {
		time: 720,
		currentSpaceUid: Uids.start,
		initialSpaceUids: [
			Uids.start,
		],
	},
	items: {
		[Uids.owner]: {
			ui: "detail",
			trigger: "open",
			uid: Uids.owner,
			title: "Owner",
			description: "Owner",
			artwork: {
				scale: 1,
				materialUid: Uids.material,
			},

			production: {
				lines: [
					{
						uid: Uids.work,
						title: "Work",
						input: [],
						outcome: {
							type: "sequence",
							outcome: [],
						},
						runtimeMs: 5000,
						ui: "default",
						visible: Uids.visibility,
					},
				],
			},
			...timeConditions(Uids),
			conditions: [
				...timeConditions(Uids).conditions,
				{
					uid: Uids.visibility,
					title: "Visibility",
					root: {
						type: "group" as const,
						operator: "and" as const,
						uid: Uids.visibilityGroup,
						title: "Visibility",
						children: facts,
						not: false,
					},
				},
			],
		},
	},
});
it("keeps visibility queries outside active-job continuation while retaining fixed duration", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			const owner = yield* spawnItemFx({
				itemUid: Uids.owner,
				spaceUid: Uids.start,
				position: {
					x: 0,
					y: 0,
				},
			});
			yield* startProductionLineFx({
				ownerItemId: owner.id,
				productionUid: Uids.work,
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const runtime = yield* readRuntimeFx();
			vi.mocked(queryFx).mockClear();
			const blockers = yield* readJobRunBlockersFx({
				job: runtime.jobs[0],
				runtime,
			});
			const batch = yield* resolveJobsStepRunnableFx({
				jobs: runtime.jobs,
				runtime,
			});

			return {
				blockers,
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
		blockers: [],
		batchRunnable: true,
		conditionCalls: 0,
		duration: 5000,
	});
});
