import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";

import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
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

it("consuming a container destroys its interior producer and detached job reservations without output or returns", () => {
	const config = inventoryTestConfigFn();
	config.items.token!.lines = [
		LineSchema.parse({
			uid: "consume-container",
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
	];
	config.items.token!.production = {
		maxQueueSize: config.items.token!.production?.maxQueueSize ?? 1,
		lines: [
			{
				uid: "consume-container",
				line: LineSchema.parse({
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
				runtimeMs: 100,
				default: true,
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
	};
	state.jobs = [
		{
			id: "work",
			ownerItemId: "producer",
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
				scope: "job",
				jobId: "work",
				inputIndex: 0,
			},
		},
		{
			id: "producer",
			itemUid: "token",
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
	];
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const settled = yield* readRuntimeFx();
			const transition = yield* (yield* CommittedTransitionsFx).read;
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
	expect(result.settled.items).toEqual([]);
	expect(result.settled.jobs).toEqual([]);
	expect(result.settled.jobQueue).toEqual([]);
	expect(result.settled.spaceUidByInstance).toEqual({
		[state.previousSpace]: "room-7",
		[readSpaceInstanceIdFn({
			spaceUid: "home",
		})]: "home",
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
	expect(result.later.items).toEqual([]);
});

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
		uid: "storage",
		line: storage,
		runtimeMs: 0,
		default: false,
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
					lineUid: "interaction-line:06388f2c16350ac2ea534baf:dragged",
					weight: 1,
				},
			],
			receiver: [
				{
					lineUid: "interaction-line:06388f2c16350ac2ea534baf:target",
					weight: 1,
				},
			],
		},
	];
	config.items.upgrade!.lines.push(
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
		},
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
		},
	);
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
