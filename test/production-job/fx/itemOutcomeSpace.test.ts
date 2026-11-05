import { readOutcomeConditionsFn } from "~/outcome/fn/readOutcomeConditionsFn";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { enqueueDefaultLineFx } from "~/production-job/fx/enqueueDefaultLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { attemptJobCompletionFx } from "~/production-job/fx/attemptJobCompletionFx";

import { fixtureFn } from "./itemOutcomeSpace.test/fixture";

it("remote output drops around the destination center while navigation and rules retain their own origins", () => {
	const { config, state } = fixtureFn();
	config.spaces![0]!.width = 9;
	config.items.upgrade!.interactions = [
		{
			uid: "interaction:8ab1a9544654db1c69f32a68",
			on: "receive" as const,
			selector: {
				type: "any",
			},
			dragged: [
				{
					lineUid: "interaction-line:8ab1a9544654db1c69f32a68:dragged",
					weight: 1,
				},
			],
		},
	];
	config.items.upgrade!.lines.push({
		uid: "interaction-line:8ab1a9544654db1c69f32a68:dragged",
		title: "dragged Apply/Receive",
		enable: "condition:always",
		disable: "condition:never",
		input: [],
		outcome: {
			type: "roll-set",
			sets: [
				{
					type: "roll",
					weight: 1,
					enable: "condition:always",
					disable: "condition:never",
					roll: [
						{
							chance: 1,
							outcome: [
								{
									type: "item",
									subject: "self",
									placement: "drop",
									destination: {
										type: "space",
										spaceUid: "home",
									},
									enable: "condition:always",
									disable: "condition:never",
								},
							],
						},
					],
				},
			],
		},
	});
	state.items = state.items.filter(({ id }) => id === "first" || id === "blocker:0");
	const output = readOutcomeRollsFn(
		readOutcomeSetsFn(config.items.warehouse!.lines[0]!.outcome!)[0]!,
	)[0]!.outcome;
	output.unshift({
		type: "space",
		space: {
			type: "space",
			spaceUid: "room-9",
		},
		...constantOutcomeConditions,
	});
	const remote = output.find(
		(outcome) =>
			outcome.type === "item" &&
			typeof outcome.destination === "object" &&
			outcome.destination.type === "space" &&
			outcome.destination.spaceUid === "room",
	);
	if (remote?.type !== "item") throw new Error("Expected remote Item outcome");
	const gates = readOutcomeConditionsFn(remote);
	if (gates === undefined) throw new Error("Expected conditional fixture outcome.");
	Object.assign(remote, {
		...gates,
		enable: "condition:warehouse-at-origin",
	});

	const runtime = Effect.runSync(
		Effect.gen(function* () {
			yield* enqueueDefaultLineFx({
				ownerItemId: "first",
			});
			yield* advanceRuntimeElapsedFx({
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
	expect(runtime.currentSpace).toBe(
		readSpaceInstanceIdFn({
			spaceUid: "room-9",
		}),
	);
	expect(
		runtime.items.filter(({ item }) => item.uid === "token").map(({ location }) => location),
	).toEqual([
		{
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "room",
			}),
			position: {
				x: 4,
				y: 0,
			},
		},
		{
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "room",
			}),
			position: {
				x: 3,
				y: 0,
			},
		},
	]);
});

it("keeps the whole multi-space completion pending, persists it, and retries on the target Board", () => {
	const { config, state } = fixtureFn();
	config.spaces[0]!.width = 4;
	config.spaces[0]!.mask = [
		{
			x: 3,
			y: 0,
		},
	];
	const positioned = readOutcomeRollsFn(
		readOutcomeSetsFn(config.items.warehouse!.lines[0]!.outcome!)[0]!,
	)[0]!.outcome[1]!;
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
			yield* advanceRuntimeElapsedFx({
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
	expect(runtime.currentSpace).toBe(
		readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
	);
	expect(runtime.previousSpace).toBeUndefined();
	expect(
		runtime.items.filter(({ item }) => item.uid === "token").map(({ location }) => location),
	).toEqual([
		{
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "room",
			}),
			position: {
				x: 1,
				y: 0,
			},
		},
		{
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "room",
			}),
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
		space: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		position: {
			x: 1,
			y: 0,
		},
	});
});

it("places random output on the addressed Board after navigation while rules keep the owner origin", () => {
	const { config, state } = fixtureFn();
	state.items = state.items.filter(({ id }) => id === "first");
	const output = readOutcomeRollsFn(
		readOutcomeSetsFn(config.items.warehouse!.lines[0]!.outcome!)[0]!,
	)[0]!.outcome;
	output.shift();
	const remote = output[0]!;
	if (remote.type !== "item") throw new Error("Expected Item outcome");
	remote.placement = "random";
	const gates = readOutcomeConditionsFn(remote);
	if (gates === undefined) throw new Error("Expected conditional fixture outcome.");
	Object.assign(remote, {
		...gates,
		enable: "condition:warehouse-at-origin",
	});

	output.unshift({
		type: "space",
		space: {
			type: "space",
			spaceUid: "room-9",
		},
		...constantOutcomeConditions,
	});
	const runtime = Effect.runSync(
		Effect.gen(function* () {
			yield* enqueueDefaultLineFx({
				ownerItemId: "first",
			});
			yield* advanceRuntimeElapsedFx({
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
	expect(runtime.currentSpace).toBe(
		readSpaceInstanceIdFn({
			spaceUid: "room-9",
		}),
	);
	expect(runtime.jobs).toEqual([]);
	const tokens = runtime.items.filter(({ item }) => item.uid === "token");
	expect(tokens).toHaveLength(2);
	for (const { location } of tokens) {
		expect(location).toMatchObject({
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "room",
			}),
		});
		if (location.scope !== "board") throw new Error("Expected Board output");
		expect(location.position.x).toBeGreaterThanOrEqual(0);
		expect(location.position.x).toBeLessThan(3);
		expect(location.position.y).toBe(0);
	}
});
