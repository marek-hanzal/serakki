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
import { selectTriggeredLineFx } from "~/line-trigger/fx/selectTriggeredLineFx";
import { whenFx } from "~/production-condition/fx/whenFx";

vi.mock("~/production-condition/fx/whenFx", async (importOriginal) => {
	const actual = await importOriginal<typeof import("~/production-condition/fx/whenFx")>();
	return {
		...actual,
		whenFx: vi.fn(actual.whenFx),
	};
});
const when = [
	{
		type: "exists",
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
			uid: "owner",
			progress: "default",
			title: "Owner",
			description: "Owner",
			artwork: {
				scale: 1,
				default: [
					"owner-art",
				],
			},
			lines: [
				{
					uid: "work",
					title: "Work",
					runtimeMs: 5000,
					input: [],
					rules: [
						{
							type: "show",
							when,
						},
						{
							type: "runtime:adjust",
							adjustMs: 100,
							when,
						},
						{
							type: "runtime:multiplier",
							multiplier: 2,
							when,
						},
					],
				},
			],
		},
	},
});
it("does not re-query visibility or captured-duration conditions for active-job availability", () => {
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
				lineUid: "work",
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const runtime = yield* readRuntimeFx();
			vi.mocked(whenFx).mockClear();
			const runnable = yield* resolveJobRunnableFx({
				job: runtime.jobs[0],
				runtime,
			});
			const batch = yield* resolveJobsStepRunnableFx({
				jobs: runtime.jobs,
				runtime,
			});
			const selected = yield* selectTriggeredLineFx({
				item: runtime.items[0],
				runtime,
				trigger: "manual",
				randomSeed: "eligibility-only",
			});
			return {
				selected: selected?.uid,
				runnable,
				batchRunnable: batch.get(runtime.jobs[0].id),
				conditionCalls: vi.mocked(whenFx).mock.calls.length,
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
		duration: 10100,
	});
});
