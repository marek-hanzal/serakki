import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { runTickRuntimeByFx } from "~test/game-tick/support/runTickRuntimeByFx";
import { enqueueDefaultLineFx } from "~/production-job/fx/enqueueDefaultLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { attemptJobCompletionFx } from "~/production-job/fx/attemptJobCompletionFx";
import { createExpiryLine } from "~test/game-config-validation/support/gameValidationTestSource";

import { fixtureFn } from "./itemOutcomeSpace.test/fixture";

it("remote output drops around a present return portal while navigation and rules retain their own origins", () => {
	const { config, state } = fixtureFn();
	config.templates![0]!.width = 9;
	config.items.upgrade!.merge = [
		{
			action: "space",
			space: 0,
			effect: "keep",
		},
	];
	state.items = state.items.filter(({ id }) => id === "first" || id === "blocker:0");
	const output = config.items.warehouse!.lines[0]!.outcome![0]!.roll[0]!.outcome;
	output.unshift({
		type: "space",
		space: 9,
		rules: [],
	});
	const remote = output.find((outcome) => outcome.type === "item" && outcome.space === 7);
	if (remote?.type !== "item") throw new Error("Expected remote Item outcome");
	remote.rules = [
		{
			type: "enable",
			when: [
				{
					type: "exists",
					query: {
						distance: "self",
						selector: {
							type: "item",
							itemUid: "warehouse",
						},
					},
				},
			],
		},
	];
	const runtime = Effect.runSync(
		Effect.gen(function* () {
			yield* enqueueDefaultLineFx({
				ownerItemId: "first",
			});
			yield* runTickRuntimeByFx({
				elapsedMs: 100,
			});
			return yield* readRuntimeFx();
		}).pipe(
			useGameFx({
				config,
				state,
			}),
		),
	);
	expect(runtime.jobs).toEqual([]);
	expect(runtime.currentSpace).toBe(9);
	expect(
		runtime.items.filter(({ item }) => item.uid === "token").map(({ location }) => location),
	).toEqual([
		{
			scope: "board",
			space: 7,
			position: {
				x: 1,
				y: 0,
			},
		},
		{
			scope: "board",
			space: 7,
			position: {
				x: 2,
				y: 0,
			},
		},
	]);
});

it("keeps the whole multi-space completion pending, persists it, and retries on the target Board", () => {
	const { config, state } = fixtureFn();
	const positioned = config.items.warehouse!.lines[0]!.outcome![0]!.roll[0]!.outcome[1]!;
	if (positioned.type !== "item") throw new Error("Expected Item outcome");
	positioned.position = {
		x: 0,
		y: 0,
	};
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* enqueueDefaultLineFx({
				ownerItemId: "first",
			});
			yield* runTickRuntimeByFx({
				elapsedMs: 100,
			});
			const blocked = yield* readRuntimeFx();
			const attempt = yield* attemptJobCompletionFx({
				jobId: blocked.jobs[0]!.id,
				runtime: blocked,
			});
			const restored = yield* fromStateFx({
				state: fromRuntimeFn({
					runtime: blocked,
				}),
			});
			const freed = {
				...restored,
				items: restored.items.filter(({ id }) => id !== "blocker:2"),
			};
			const completed = yield* attemptJobCompletionFx({
				jobId: blocked.jobs[0]!.id,
				runtime: freed,
			});
			return {
				blocked,
				attempt,
				restored,
				completed,
			};
		}).pipe(
			useGameFx({
				config,
				state,
			}),
		),
	);
	expect(result.attempt).toMatchObject({
		type: "blocked",
		runtime: result.blocked,
	});
	if (result.attempt.type === "blocked") expect(result.attempt.runtime).toBe(result.blocked);
	expect(result.blocked.jobs).toHaveLength(1);
	expect(result.blocked.jobs[0]!.remainingMs).toBe(0);
	expect(result.blocked.items.map(({ id }) => id)).toEqual(state.items.map(({ id }) => id));
	expect(result.restored.jobs).toEqual(result.blocked.jobs);
	expect(result.completed.type).toBe("completed");
	if (result.completed.type !== "completed") throw new Error("Expected completed Job");
	const runtime = result.completed.runtime;
	expect(runtime.jobs).toEqual([]);
	expect(runtime.currentSpace).toBe(0);
	expect(runtime.previousSpace).toBeUndefined();
	expect(
		runtime.items.filter(({ item }) => item.uid === "token").map(({ location }) => location),
	).toEqual([
		{
			scope: "board",
			space: 7,
			position: {
				x: 1,
				y: 0,
			},
		},
		{
			scope: "board",
			space: 7,
			position: {
				x: 2,
				y: 0,
			},
		},
	]);
	expect(
		runtime.items.find(({ id, item }) => item.uid === "upgrade" && !id.startsWith("blocker:"))
			?.location,
	).toEqual({
		scope: "board",
		space: 0,
		position: {
			x: 1,
			y: 0,
		},
	});
});

it("random remote output uses the target dimensions after navigation and leaves rules anchored at the owner", () => {
	const { config, state } = fixtureFn();
	state.items = state.items.filter(({ id }) => id === "first");
	const output = config.items.warehouse!.lines[0]!.outcome![0]!.roll[0]!.outcome;
	output.shift();
	const remote = output[0]!;
	if (remote.type !== "item") throw new Error("Expected Item outcome");
	remote.placement = "random";
	remote.rules = [
		{
			type: "enable",
			when: [
				{
					type: "exists",
					query: {
						distance: "self",
						selector: {
							type: "item",
							itemUid: "warehouse",
						},
					},
				},
			],
		},
	];
	output.unshift({
		type: "space",
		space: 9,
		rules: [],
	});
	const runtime = Effect.runSync(
		Effect.gen(function* () {
			yield* enqueueDefaultLineFx({
				ownerItemId: "first",
			});
			yield* runTickRuntimeByFx({
				elapsedMs: 100,
			});
			return yield* readRuntimeFx();
		}).pipe(
			useGameFx({
				config,
				state,
			}),
		),
	);
	expect(runtime.currentSpace).toBe(9);
	expect(runtime.jobs).toEqual([]);
	const tokens = runtime.items.filter(({ item }) => item.uid === "token");
	expect(tokens).toHaveLength(2);
	for (const { location } of tokens) {
		expect(location).toMatchObject({
			scope: "board",
			space: 7,
		});
		if (location.scope !== "board") throw new Error("Expected Board output");
		expect(location.position.x).toBeGreaterThanOrEqual(0);
		expect(location.position.x).toBeLessThan(3);
		expect(location.position.y).toBe(0);
	}
});

it("keeps kill-switch terminal discard policy on a full remote Board", () => {
	const { config, state } = fixtureFn();
	const owner = config.items.warehouse!;
	const positioned = owner.lines[0]!.outcome![0]!.roll[0]!.outcome[1]!;
	if (positioned.type !== "item") throw new Error("Expected Item outcome");
	positioned.position = {
		x: 0,
		y: 0,
	};
	owner.terminationMode = "kill-switch";
	owner.lifetime = {
		durationMs: 100,
		enable: true,
		rules: [],
	};
	owner.lines = [
		createExpiryLine(owner.lines[0]!.outcome!, "expiry:remote"),
	];
	state.items[0]!.schedule = {
		remainingDurationMs: 100,
	};
	const runtime = Effect.runSync(
		Effect.gen(function* () {
			yield* runTickRuntimeByFx({
				elapsedMs: 300,
			});
			return yield* readRuntimeFx();
		}).pipe(
			useGameFx({
				config,
				state,
			}),
		),
	);
	expect(runtime.items.some(({ id }) => id === "first")).toBe(false);
	expect(runtime.jobs).toEqual([]);
	expect(runtime.items.filter(({ item }) => item.uid === "token")).toHaveLength(1);
	expect(runtime.items.find(({ item }) => item.uid === "token")?.location).toEqual({
		scope: "board",
		space: 7,
		position: {
			x: 1,
			y: 0,
		},
	});
});
