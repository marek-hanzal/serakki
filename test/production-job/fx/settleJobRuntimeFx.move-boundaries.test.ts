import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { BackgroundSimulationWindowMs } from "~/game-tick/constant/BackgroundSimulationWindowMs";
import {
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Random } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { config, prepareFx, readFx, savedStateFx } from "./settleJobRuntimeFx.move.test/fixture";

it("retains a strict completed job when the live moved destination cannot return its reservation", () => {
	const current = structuredClone(config);
	const transport = readOutcomeRollsFn(
		readOutcomeSetsFn(current.items.portal.lines[0].outcome!)[0],
	)[0];
	transport.outcome.splice(1);
	current.items.forbidden.lines = [
		{
			uid: "remove",
			title: "Remove",
			...constantLineConditions,

			input: [],
			outcome: {
				type: "roll-set",
				sets: [
					{
						type: "roll",
						...constantOutcomeConditions,
						weight: 1,
						roll: [
							{
								chance: 1,
								outcome: [
									{
										type: "remove",
										...constantOutcomeConditions,
									},
								],
							},
						],
					},
				],
			},
		},
	];
	current.items.forbidden.lifetime = {
		durationMs: 500,
		lines: [
			{
				lineUid: "remove",
				weight: 1,
			},
		],
	};
	let identity = 0;
	const result = Effect.runSync(
		Effect.gen(function* () {
			const prepared = yield* prepareFx;
			for (const x of [
				0,
				2,
			])
				yield* spawnItemFx({
					id: `blocker-${x}`,
					itemUid: "forbidden",
					location: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "room-7",
						}),
						position: {
							x,
							y: 0,
						},
					},
				});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 1 * BackgroundSimulationWindowMs,
			});
			const blocked = yield* readFx;
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 2 * BackgroundSimulationWindowMs,
			});
			const retried = yield* readFx;
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 3 * BackgroundSimulationWindowMs,
			});
			return {
				prepared,
				blocked,
				retried,
				saved: yield* savedStateFx,
			};
		}).pipe(
			useGameFx({
				config: current,
			}),
			Effect.provideService(
				RuntimeIdentityFx,
				Effect.sync(() => `capacity-${identity++}`),
			),
			Random.withSeed("live-capacity"),
		),
	);
	const { prepared, blocked, retried, saved } = result;
	expect(
		blocked.runtime.jobs.find((job) => job.ownerItemId === prepared.walkerId)?.remainingMs,
	).toBe(0);
	expect(
		blocked.runtime.items.find((item) => item.id === prepared.walkerId)?.location,
	).toMatchObject({
		scope: "board",
		space: prepared.room,
	});
	expect(blocked.runtime.items.find((item) => item.id === prepared.toolId)?.location.scope).toBe(
		"reserved",
	);
	expect(
		blocked.events.some(
			(event) => event.type === "item:moved" || event.type === "item:discarded",
		),
	).toBe(false);
	expect(retried.runtime.jobs).toEqual(
		blocked.runtime.jobs.map((job) =>
			job.ownerItemId === prepared.keptId
				? {
						...job,
						remainingMs: job.remainingMs - 2 * BackgroundSimulationWindowMs,
					}
				: job,
		),
	);
	expect(saved.jobs.some((job) => job.ownerItemId === prepared.walkerId)).toBe(false);
	expect(saved.items.find((item) => item.id === prepared.toolId)?.location).toMatchObject({
		scope: "board",
		space: readSpaceInstanceIdFn({
			spaceUid: "room-7",
		}),
	});
});
it("rejects a self-contained saved owner before its detached reservations can settle", () => {
	const current = structuredClone(config);
	current.items.walker.interactions = [
		{
			uid: "interaction:90558a03544c8f1a78560992",
			on: "apply" as const,
			selector: {
				type: "item",
				itemUid: "portal",
			},
			dragged: [
				{
					lineUid: "interaction-line:90558a03544c8f1a78560992:dragged",
					weight: 1,
				},
			],
		},
	];
	current.items.walker.lines.push({
		uid: "interaction-line:90558a03544c8f1a78560992:dragged",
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
									type: "remove",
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
	let identity = 0;
	const prepared = Effect.runSync(
		prepareFx.pipe(
			useGameFx({
				config: current,
			}),
			Effect.provideService(
				RuntimeIdentityFx,
				Effect.sync(() => `self-${identity++}`),
			),
			Random.withSeed("self-container"),
		),
	);
	// Admission must reject this topology before retained work can mutate it.
	const room = readSpaceInstanceIdFn({
		spaceUid: "room",
		ownerItemId: prepared.walkerId,
	});
	const state = {
		...prepared.state,
		currentSpace:
			prepared.state.currentSpace === prepared.room ? room : prepared.state.currentSpace,
		previousSpace:
			prepared.state.previousSpace === prepared.room ? room : prepared.state.previousSpace,
		spaceUidByInstance: Object.fromEntries(
			Object.entries(prepared.state.spaceUidByInstance).map(([space, uid]) => [
				space === prepared.room ? room : space,
				uid,
			]),
		),
		items: prepared.state.items
			.filter((item) => item.id !== prepared.bagId)
			.map((item) =>
				item.id === prepared.walkerId
					? {
							...item,
							inventories: {
								room,
							},
						}
					: item,
			)
			.map((item) =>
				item.location.scope === "board" && item.location.space === prepared.room
					? {
							...item,
							location: {
								...item.location,
								space: room,
							},
						}
					: item,
			),
	};
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 1 * BackgroundSimulationWindowMs,
			});
			return yield* savedStateFx;
		}).pipe(
			useGameFx({
				config: current,
				state,
			}),
			Random.withSeed("self-completion"),
			Effect.result,
		),
	);
	expect(result).toMatchObject({
		_tag: "Failure",
		failure: {
			_tag: "RuntimeInvalidError",
			result: {
				issues: expect.arrayContaining([
					{
						type: "space:inventory",
						itemId: prepared.walkerId,
						space: room,
						path: expect.any(Array),
						reason: "self-contained",
					},
				]),
			},
		},
	});
});
