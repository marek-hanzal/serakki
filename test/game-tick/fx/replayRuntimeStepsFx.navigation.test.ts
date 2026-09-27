import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { validateGameConfigFx } from "~/game-config-validation/fx/validateGameConfigFx";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";

const base = (uid: string) => ({
	uid,
	title: uid,
	description: uid,
	artwork: {
		scale: 1,
		default: [
			`artwork:${uid}`,
		],
	},
});
const line = (uid: string, runtimeMs: number, space: number | "previous") => ({
	uid,
	title: uid,
	runtimeMs,
	input: [],
	rules: [],
	outcome: {
		set: [
			{
				rules: [],
				roll: [
					{
						type: "guaranteed",
						outcome: [
							{
								type: "space",
								space,
								rules: [],
							},
						],
					},
				],
			},
		],
	},
});
const createConfigFn = (destination: number | "previous") =>
	GameConfigSchema.parse({
		resources: {
			hero: "hero",
		},
		meta: {
			id: "navigation-replay",
			title: "Navigation replay",
			board: {
				width: 3,
				height: 1,
			},
		},
		templates: [
			{
				uid: "start",
				title: "Start",
				width: 3,
				height: 1,
				board: [],
			},
		],
		start: {
			currentSpace: 0,
			spaces: [
				{
					space: 0,
					templateUid: "start",
				},
			],
		},
		items: {
			outward: {
				...base("outward"),
				lines: [
					line("outward-line", 100, 1),
				],
			},
			inward: {
				...base("inward"),
				lines: [
					line("inward-line", 200, destination),
				],
			},
		},
	});
const runFn = (steps: number[], destination: number | "previous" = "previous") => {
	const config = createConfigFn(destination);
	return Effect.runSync(
		Effect.gen(function* () {
			expect(
				(yield* validateGameConfigFx({
					config,
					provenance: {
						items: {},
					},
				})).filter((d) => d.severity === "error"),
			).toEqual([]);
			for (const [x, id] of [
				"outward",
				"inward",
			].entries()) {
				yield* spawnItemFx({
					id,
					itemUid: id,
					location: {
						scope: "board",
						space: 0,
						position: {
							x,
							y: 0,
						},
					},
				});
				yield* enqueueLineFx({
					ownerItemId: id,
					lineUid: `${id}-line`,
				});
			}
			let stableRuntime;
			for (const elapsedMs of steps) {
				stableRuntime = (yield* advanceRuntimeElapsedFx({
					elapsedMs,
				})).stableRuntime;
			}
			const result = yield* readRuntimeFx();
			expect(
				(yield* checkRuntimeFx({
					runtime: result,
				})).issues,
			).toEqual([]);
			return {
				stable: stableRuntime === result,
				events: (yield* (yield* RuntimeStoreFx).read).events.filter(
					(event) => event.type === "current-space:changed",
				),
				currentSpace: result.currentSpace,
				previousSpace: result.previousSpace,
				jobs: result.jobs.length,
				queue: result.jobQueue.length,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
};

it("settles Previous Space between fixed steps even when both steps share one publication", () => {
	const split = runFn([
		100,
		100,
	]);
	const grouped = runFn([
		200,
	]);
	expect(grouped).toMatchObject({
		currentSpace: 0,
		previousSpace: 1,
		jobs: 0,
		queue: 0,
	});
	expect(grouped.currentSpace).toBe(split.currentSpace);
	expect(grouped.previousSpace).toBe(split.previousSpace);
	// The outer transition is net-zero, despite navigation in both complete steps.
	expect(grouped.events).toEqual([]);
});

it("does not overwrite the last fixed step's history with the outer transaction origin", () => {
	const split = runFn(
		[
			100,
			100,
		],
		2,
	);
	const grouped = runFn(
		[
			200,
		],
		2,
	);
	expect(grouped).toMatchObject({
		currentSpace: 2,
		previousSpace: 1,
		jobs: 0,
		queue: 0,
	});
	expect(grouped.previousSpace).toBe(split.previousSpace);
	expect(grouped.events).toEqual([
		{
			type: "current-space:changed",
			previousSpace: 0,
			currentSpace: 2,
		},
	]);
});

it("keeps the exact stable-runtime proof after replayed navigation has settled", () => {
	const grouped = runFn([
		1000,
	]);
	const split = runFn([
		100,
		100,
		800,
	]);
	const { events: _groupEvents, ...groupedState } = grouped;
	const { events: _splitEvents, ...splitState } = split;
	expect(groupedState).toEqual(splitState);
	expect(grouped.stable).toBe(true);
	expect(grouped.previousSpace).toBe(1);
});
