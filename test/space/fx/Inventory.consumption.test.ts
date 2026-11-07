import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";

import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import {
	inventoryTestConfigFn,
	inventoryStateFn,
	applyReceiveInventoryItemsFx,
} from "~test/space/support/inventoryTestConfig";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { startLineRuntimeFx } from "~/production-job/fx/startLineRuntimeFx";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { createSelfConsumingInventoryFn } from "./Inventory.consumption.test/createSelfConsumingInventoryFn";

it("Consume start destroys the container and interior work while a reserved Inventory survives save and completion", () => {
	const config = inventoryTestConfigFn();
	config.items.token!.counters = [
		{
			uid: "energy",
			title: "Energy",
			initial: 2,
			min: 0,
			max: 10,
		},
	];
	config.items.token!.production = {
		maxQueueSize: config.items.token!.production?.maxQueueSize ?? 1,
		defaultLineUid: "consume-container",
		lines: [
			{
				...LineSchema.parse({
					uid: "consume-container:production:consume-container",
					title: "Consume",
					description: "Consume",
					input: [
						{
							type: "materials",
							mode: "consume",
							query: {
								distance: "far",
								selector: {
									type: "item",
									itemUid: "warehouse",
								},
							},
							quantity: 1,
						},
						{
							type: "materials",
							mode: "reserve",
							query: {
								distance: "far",
								selector: {
									type: "item",
									itemUid: "upgrade",
								},
							},
							quantity: 1,
						},
						{
							type: "counter",
							target: {
								type: "self",
							},
							counterUid: "energy",
							cost: 1,
						},
					],
					outcome: {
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
												type: "item",
												itemUid: "token",
												placement: "drop",
												quantity: {
													min: 1,
													max: 1,
												},
											},
										],
									},
								],
							},
						],
					},
				}),
				uid: "consume-container",
				runtimeMs: {
					base: 100,
				},
				ui: "default",
			},
		],
	};
	const state = inventoryStateFn([]);
	state.currentSpace = readSpaceInstanceIdFn({
		spaceUid: "room",
		ownerItemId: "container",
	});
	state.previousSpace = readSpaceInstanceIdFn({
		spaceUid: "room-7",
	});
	state.spaceUidByInstance = {
		...state.spaceUidByInstance,
		[state.previousSpace]: "room-7",
		[readSpaceInstanceIdFn({
			spaceUid: "room",
			ownerItemId: "container",
		})]: "room",
		[readSpaceInstanceIdFn({
			spaceUid: "room",
			ownerItemId: "external-tool",
		})]: "room",
	};
	state.jobs = [
		{
			id: "work",
			ownerItemId: "interior-producer",
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "consume-container",
			}),
			durationMs: 100,
			remainingMs: 0,
		},
	];
	state.items = [
		{
			id: "container",
			itemUid: "warehouse",
			inventories: {
				room: readSpaceInstanceIdFn({
					spaceUid: "room",
					ownerItemId: "container",
				}),
			},
			location: {
				scope: "input",
				ownerItemId: "producer",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "consume-container",
				}),
				inputIndex: 0,
			},
		},
		{
			id: "producer",
			itemUid: "token",
			counters: {
				energy: {
					value: 2,
				},
			},
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				position: {
					x: 0,
					y: 0,
				},
			},
		},
		{
			id: "interior-producer",
			itemUid: "token",
			counters: {
				energy: {
					value: 2,
				},
			},
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "room",
					ownerItemId: "container",
				}),
				position: {
					x: 0,
					y: 0,
				},
			},
		},
		{
			id: "reserved",
			itemUid: "upgrade",
			location: {
				scope: "reserved",
				jobId: "work",
				inputIndex: 1,
			},
		},
		{
			id: "external-tool",
			itemUid: "upgrade",
			inventories: {
				room: readSpaceInstanceIdFn({
					spaceUid: "room",
					ownerItemId: "external-tool",
				}),
			},
			location: {
				scope: "input",
				ownerItemId: "producer",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "consume-container",
				}),
				inputIndex: 1,
			},
		},
		{
			id: "reserved-interior",
			itemUid: "token",
			counters: {
				energy: {
					value: 2,
				},
			},
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "room",
					ownerItemId: "external-tool",
				}),
				position: {
					x: 0,
					y: 0,
				},
			},
		},
	];
	const result = Effect.runSync(
		Effect.gen(function* () {
			const transitions = yield* CommittedTransitionsFx;
			const before = yield* readRuntimeFx();
			const beforeTransition = yield* transitions.read;
			const beforeState = structuredClone(
				fromRuntimeFn({
					runtime: before,
				}),
			);
			expect(
				(yield* checkRuntimeFx({
					runtime: before,
				})).issues,
			).toEqual([]);
			const tool = before.items.find((item) => item.id === "external-tool")!;
			const rejected = yield* Effect.result(
				modifyRuntimeFx((runtime) =>
					Effect.gen(function* () {
						const [job, candidate, facts] = yield* startLineRuntimeFx({
							ownerItemId: "producer",
							executionUid: readItemLineUseUidFn({
								type: "production",
								uid: "consume-container",
							}),
							runtime,
						});
						expect(
							candidate.items.find((item) => item.id === "producer")?.counters?.energy
								.value,
						).toBe(1);
						expect(
							candidate.items.some(
								(item) =>
									item.id === "container" ||
									item.id === "interior-producer" ||
									item.id === "reserved",
							),
						).toBe(false);
						expect(candidate.spaceUidByInstance[state.currentSpace]).toBeUndefined();
						expect(candidate.currentSpace).toBe(
							readSpaceInstanceIdFn({
								spaceUid: "home",
							}),
						);
						expect(candidate.jobs).toEqual([
							job,
						]);
						expect(
							candidate.items.find((item) => item.id === tool.id)?.location,
						).toEqual({
							scope: "reserved",
							jobId: job.id,
							inputIndex: 1,
						});
						expect(facts.some((fact) => fact.type === "item:consumed")).toBe(true);
						expect(facts.some((fact) => fact.type === "item:removed")).toBe(true);
						return yield* Effect.fail("test-rejected-start");
					}),
				),
			);
			expect(Result.isFailure(rejected)).toBe(true);
			if (Result.isFailure(rejected)) expect(rejected.failure).toBe("test-rejected-start");
			const rolledBack = yield* readRuntimeFx();
			expect(rolledBack).toBe(before);
			expect(yield* transitions.read).toBe(beforeTransition);
			expect(
				fromRuntimeFn({
					runtime: rolledBack,
				}),
			).toEqual(beforeState);
			expect(rolledBack.items.find((item) => item.id === tool.id)).toBe(tool);
			expect(tool.location.scope).toBe("input");
			yield* startLineFx({
				ownerItemId: "producer",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "consume-container",
				}),
			});
			const settled = yield* readRuntimeFx();
			const transition = yield* (yield* CommittedTransitionsFx).read;
			const saved = StateSchema.parse(
				JSON.parse(
					JSON.stringify(
						fromRuntimeFn({
							runtime: settled,
						}),
					),
				),
			);
			const hydrated = yield* fromStateFx({
				state: saved,
			});
			expect(hydrated.jobs).toEqual(settled.jobs);
			expect(hydrated.spaceUidByInstance).toEqual(settled.spaceUidByInstance);
			expect(hydrated.items.find((item) => item.id === "external-tool")?.inventories).toEqual(
				settled.items.find((item) => item.id === "external-tool")?.inventories,
			);
			yield* modifyRuntimeFx(() =>
				Effect.succeed([
					undefined,
					hydrated,
				] as const),
			);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 1000,
			});
			return {
				settled,
				transition,
				later: yield* readRuntimeFx(),
			};
		}).pipe(
			useGameFx({
				config,
				state,
			}),
		),
	);
	expect(result.settled.items.map((item) => item.id)).toEqual([
		"producer",
		"external-tool",
		"reserved-interior",
	]);
	expect(result.settled.items.find((item) => item.id === "external-tool")?.location.scope).toBe(
		"reserved",
	);
	expect(
		result.settled.items.find((item) => item.id === "producer")?.counters?.energy.value,
	).toBe(1);
	expect(result.settled.jobs).toMatchObject([
		{
			ownerItemId: "producer",
			remainingMs: 100,
		},
	]);
	expect(result.settled.jobQueue).toEqual([]);
	expect(result.settled.spaceUidByInstance).toEqual({
		[state.previousSpace]: "room-7",
		[readSpaceInstanceIdFn({
			spaceUid: "home",
		})]: "home",
		[readSpaceInstanceIdFn({
			spaceUid: "room",
			ownerItemId: "external-tool",
		})]: "room",
	});
	expect(result.settled.currentSpace).toBe(
		readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
	);
	expect(result.settled.previousSpace).not.toBe(
		readSpaceInstanceIdFn({
			spaceUid: "room",
			ownerItemId: "container",
		}),
	);
	expect(result.transition.events.some((event) => event.type === "item:placed")).toBe(false);
	expect(result.settled.previousSpace).toBe(state.previousSpace);
	expect(
		result.transition.events.filter((event) => event.type === "current-space:changed"),
	).toEqual([
		{
			type: "current-space:changed",
			previousSpace: state.currentSpace,
			currentSpace: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			destroyedSpaceUid: "room",
		},
	]);
	expect(result.later.jobs).toEqual([]);
	expect(result.later.items.find((item) => item.id === "producer")?.counters?.energy.value).toBe(
		1,
	);
	expect(result.later.items.filter((item) => item.item.uid === "token")).toHaveLength(3);
	expect(result.later.items.find((item) => item.id === "external-tool")?.location.scope).toBe(
		"board",
	);
	expect(result.later.items.find((item) => item.id === "external-tool")?.inventories).toEqual(
		result.settled.items.find((item) => item.id === "external-tool")?.inventories,
	);
	expect(result.later.spaceUidByInstance).toEqual(result.settled.spaceUidByInstance);
	const originalInterior = result.settled.items.find((item) => item.id === "reserved-interior")!;
	expect(result.later.items.find((item) => item.id === originalInterior.id)).toMatchObject({
		item: originalInterior.item,
		location: originalInterior.location,
	});
});

it.each([
	{
		reserve: true,
		durationMs: 100,
	},
	{
		reserve: false,
		durationMs: 0,
	},
])(
	"commits self-consuming Inventory destruction with Reserve=$reserve and duration=$durationMs",
	({ reserve, durationMs }) => {
		const { config, state, room, home } = createSelfConsumingInventoryFn({
			reserve,
			durationMs,
		});
		Effect.runSync(
			Effect.gen(function* () {
				const before = yield* readRuntimeFx();
				expect(
					(yield* checkRuntimeFx({
						runtime: before,
					})).issues,
				).toEqual([]);
				expect(before.currentSpace).toBe(room);
				expect(before.jobQueue).toHaveLength(1);
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const after = yield* readRuntimeFx();
				expect(after.items).toEqual([]);
				expect(after.jobs).toEqual([]);
				expect(after.jobQueue).toEqual([]);
				expect(after.spaceUidByInstance).toEqual({
					[home]: "home",
				});
				expect(after.currentSpace).toBe(home);
				expect(
					(yield* checkRuntimeFx({
						runtime: after,
					})).issues,
				).toEqual([]);
				const committed = yield* (yield* CommittedTransitionsFx).read;
				expect(committed.runtime).toBe(after);
				expect(
					committed.events.some(
						(event) =>
							event.type === "item:placed" ||
							event.type === "job:completed" ||
							event.type === "job:started",
					),
				).toBe(false);
				expect(committed.events.filter((event) => event.type === "item:consumed")).toEqual([
					expect.objectContaining({
						sourceItemId: "container",
					}),
				]);
				expect(
					committed.events.filter(
						(event) =>
							event.type === "item:removed" && event.snapshot.id === "container",
					),
				).toHaveLength(1);
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const later = yield* readRuntimeFx();
				expect(later.items).toEqual([]);
				expect(later.jobs).toEqual([]);
				expect(later.jobQueue).toEqual([]);
				expect((yield* (yield* CommittedTransitionsFx).read).events).toEqual([]);
			}).pipe(
				useGameFx({
					config,
					state: StateSchema.parse(state),
				}),
			),
		);
	},
);

it("removing a container releases its passive input but destroys the room after the owner was temporarily detached", () => {
	const config = inventoryTestConfigFn();
	const storage = LineSchema.parse({
		uid: "storage",
		title: "Storage",
		description: "Storage",
		input: [
			{
				type: "materials",
				mode: "consume",
				query: {
					distance: "far",
					selector: {
						type: "item",
						itemUid: "token",
					},
				},
				quantity: 1,
			},
		],
	});
	config.items.warehouse!.production!.lines.push({
		...storage,
		uid: "storage",
		runtimeMs: {
			base: 0,
		},
		ui: "default",
	});
	config.items.upgrade!.interactions = [
		{
			uid: "interaction:06388f2c16350ac2ea534baf",
			on: "apply" as const,
			selector: {
				type: "item",
				itemUid: "warehouse",
			},
			dragged: [
				{
					uid: "interaction-line:06388f2c16350ac2ea534baf:dragged",
					title: "dragged Apply/Receive",
					input: [],
					outcome: {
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
												type: "remove",
											},
										],
									},
								],
							},
						],
					},
					weight: 1,
				},
			],
			receiver: [
				{
					uid: "interaction-line:06388f2c16350ac2ea534baf:target",
					title: "target Apply/Receive",
					input: [],
					outcome: {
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
												type: "remove",
											},
										],
									},
								],
							},
						],
					},
					weight: 1,
				},
			],
		},
	];
	const state = inventoryStateFn([
		{
			id: "first",
			itemUid: "warehouse",
			x: 0,
		},
		{
			id: "tool",
			itemUid: "upgrade",
			x: 1,
		},
	]);
	state.items[0]!.inventories = {
		room: readSpaceInstanceIdFn({
			spaceUid: "room",
			ownerItemId: "first",
		}),
	};
	state.spaceUidByInstance = {
		...state.spaceUidByInstance,
		[readSpaceInstanceIdFn({
			spaceUid: "room",
			ownerItemId: "first",
		})]: "room",
	};
	state.items.push(
		{
			id: "buffered",
			itemUid: "token",
			location: {
				scope: "input",
				ownerItemId: "first",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "storage",
				}),
				inputIndex: 0,
			},
		},
		{
			id: "interior",
			itemUid: "token",
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "room",
					ownerItemId: "first",
				}),
				position: {
					x: 0,
					y: 0,
				},
			},
		},
	);
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* applyReceiveInventoryItemsFx("tool", "first");
			return yield* readRuntimeFx();
		}).pipe(
			useGameFx({
				config,
				state,
			}),
		),
	);
	expect(result.items.map((item) => item.id)).toEqual([
		"buffered",
	]);
	expect(result.items[0]!.location).toEqual({
		scope: "board",
		space: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		position: {
			x: 0,
			y: 0,
		},
	});
	expect(result.spaceUidByInstance).toEqual({
		[readSpaceInstanceIdFn({
			spaceUid: "home",
		})]: "home",
	});
});
