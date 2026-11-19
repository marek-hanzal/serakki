import type { z } from "zod";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { createDropFixtureFx } from "~test/item-interaction/support/dropItemFixture";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import {
	InteractionTestUids as U,
	interactionCheckpointFn,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";

import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import {
	createInteractionTestConfig,
	exactDropCommandFn,
	guaranteedInteractionOutput,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";

const L = {
	defaultReceive: 601,
	unusedApply: 602,
	returnPortal: 603,
	alternatePortal: 604,
	previousMissing: 605,
	transport: 606,
	replaceOutput: 607,
	removeReceiver: 608,
	rollbackOutput: 609,
	fullDestination: 610,
	explicitSource: 611,
	rejectSource: 612,
	sourceClock: 701,
	paidLine: 801,
} as const;
const makeConfig = (
	binding: createInteractionTestConfig.Binding = {
		rule: {
			uid: L.defaultReceive,
			on: "receive" as const,
			selector: {
				type: "any",
			},
			dragged: {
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
										type: "item",
										subject: "self",
										placement: "drop",
										destination: {
											type: "space",
											spaceUid: U.room7,
										},
									},
								],
							},
						],
					},
				],
			},
		},
	},
) => {
	const config = createInteractionTestConfig({
		rule: {
			uid: L.unusedApply,
			on: "apply" as const,
			selector: {
				type: "item",
				itemUid: U.target,
			},
			dragged: {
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
	});
	delete config.items[U.source].interactions;
	config.items[U.target].interactions = [
		binding.rule,
	];
	return config;
};

const R = {
	source: {
		id: 1001,
		revision: 2001,
	},
	target: {
		id: 1002,
		revision: 2002,
	},
	otherReturn: {
		id: 1003,
		revision: 2003,
	},
	stock: {
		id: 1004,
		revision: 2004,
	},
	blocker: {
		id: 1005,
		revision: 2005,
	},
	sourceInventory: 4,
	returnPortal: {
		id: 1006,
		revision: 2006,
	},
} as const;
const boardItem = (
	reference: {
		readonly id: number;
		readonly revision: number;
	},
	itemId: number,
	x: number,
	space = 1,
	y = 0,
) => ({
	id: reference.id,
	revision: reference.revision,
	itemUid: itemId,
	location: {
		space,
		position: {
			x,
			y,
		},
	},
});

const makeState = (): z.infer<typeof StateSchema> => ({
	cheats: {
		everEnabled: false,
		speedUpGameplay: false,
	},
	time: 720,
	currentSpace: 1,
	spaces: [
		{
			id: 1,
			ownerId: 0,
			creatingDef: U.home,
			activeDef: U.home,
		},
		{
			id: 2,
			ownerId: 0,
			creatingDef: U.room7,
			activeDef: U.room7,
		},
		{
			id: 3,
			ownerId: 0,
			creatingDef: U.room9,
			activeDef: U.room9,
		},
	],
	items: [
		boardItem(R.source, U.source, 0),
		boardItem(R.target, U.target, 3),
	],
	jobs: [],
});

const attemptInteractionFx = ({
	config,
	checkpoint,
}: {
	config: GameConfigSchema.Type;
	checkpoint: CheckpointSchema.Type;
}) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fixture = yield* createDropFixtureFx(config, checkpoint),
				before = fixture.readCheckpointFn();
			const source = before.state.items.find(({ id }) => id === 1001),
				target = before.state.items.find(({ id }) => id === 1002);
			if (!source || !target)
				throw new Error("Expected exact authored interaction participants.");
			const { result: attempt, reply } = fixture.dropFn(exactDropCommandFn(source, target));
			return {
				before: before.state,
				after: fixture.readCheckpointFn().state,
				attempt,
				events: reply.events,
				beforeCheckpoint: before,
				afterCheckpoint: fixture.readCheckpointFn(),
			};
		}),
	);

describe("receiver-owned Space interaction", () => {
	it.each([
		{
			type: "space",
			spaceUid: U.home,
		},
		"previous",
	] as const)(
		"drops from the actual destination center despite a portal-like Item (%s), independently of the viewed Space",
		async (returnSpace) => {
			const config = makeConfig();
			config.meta.defaultSpaceSize = {
				width: 8,
				height: 4,
			};
			for (const space of config.spaces) Object.assign(space, config.meta.defaultSpaceSize);
			config.items[U.blocker].interactions = [
				{
					uid: L.returnPortal,
					on: "receive" as const,
					selector: {
						type: "any",
					},
					dragged: {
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
												type: "item",
												subject: "self",
												placement: "drop",
												destination: returnSpace,
											},
										],
									},
								],
							},
						],
					},
				},
			];
			config.items[U.output].interactions = [
				{
					uid: L.alternatePortal,
					on: "receive" as const,
					selector: {
						type: "any",
					},
					dragged: {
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
												type: "item",
												subject: "self",
												placement: "drop",
												destination: "previous",
											},
										],
									},
								],
							},
						],
					},
				},
			];
			const state = makeState();
			state.currentSpace = 3;
			state.items.push(boardItem(R.returnPortal, U.blocker, 0, 2));
			state.items.push(boardItem(R.otherReturn, U.output, 7, 2, 3));
			// Different receiving Lines must not influence the explicit destination origin.
			if (returnSpace === "previous") delete config.items[U.output].interactions;
			const result = await Effect.runPromise(
				attemptInteractionFx({
					config,
					checkpoint: interactionCheckpointFn(state),
				}),
			);
			expect(result.attempt.kind).toBe("interaction");
			expect(result.after.items.find((item) => item.id === 1001)?.location).toEqual({
				space: 2,
				position: {
					x: 4,
					y: 2,
				},
			});
			expect(result.after.currentSpace).toBe(3);
			expect(result.after.previousSpace).toBeUndefined();
		},
	);

	it("rejects Previous Space without history before target effects or outcomes and never swaps", async () => {
		const result = await Effect.runPromise(
			attemptInteractionFx({
				config: makeConfig({
					rule: {
						uid: L.previousMissing,
						on: "receive" as const,
						selector: {
							type: "any",
						},
						dragged: {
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
													type: "item",
													subject: "self",
													placement: "drop",
													destination: "previous",
												},
											],
										},
									],
								},
							],
						},
						receiver: InteractionBranchSchema.parse({
							type: "roll-set",
							sets: guaranteedInteractionOutput().sets.map((set) => ({
								...set,
								roll: [
									{
										chance: 1 as const,
										outcome: [
											{
												type: "replace",
												itemUid: U.result,
											},
										],
									},
									...readOutcomeRollsFn(set),
								],
							})),
						}),
					},
				}),
				checkpoint: interactionCheckpointFn(makeState()),
			}),
		);
		expect(result.attempt).toMatchObject({
			kind: "reject",
			reason: "blocked",
		});
		expect(result.after).toEqual(result.before);
	});

	it.each([
		{
			type: "space",
			spaceUid: U.room7,
		},
		"previous",
	] as const)("transports to %s with its lifetime, without player navigation", async (space) => {
		const config = makeConfig({
			rule: {
				uid: L.transport,
				on: "receive" as const,
				selector: {
					type: "any",
				},
				dragged: {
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
											type: "item",
											subject: "self",
											placement: "drop",
											destination: space,
										},
									],
								},
							],
						},
					],
				},
			},
		});
		config.meta.defaultSpaceSize = {
			width: 8,
			height: 4,
		};
		for (const space of config.spaces) Object.assign(space, config.meta.defaultSpaceSize);
		config.items[U.source].interval = [
			...(config.items[U.source].interval ?? []).filter(
				(timer) => timer.uid !== L.sourceClock,
			),
			{
				uid: L.sourceClock,
				intervalMs: 100000,
				type: "sequence",
				outcome: [],
			},
		];
		const state = makeState();
		state.previousSpace = 2;
		state.items[0]!.revision = 2001;
		state.items[1]!.revision = 2002;
		state.items[0]!.schedule = {
			[L.sourceClock]: {
				remainingMs: 12_345,
			},
		};
		const result = await Effect.runPromise(
			attemptInteractionFx({
				config,
				checkpoint: interactionCheckpointFn(state),
			}),
		);
		expect(result.attempt.kind).toBe("interaction");
		expect(result.after.items.find((item) => item.id === 1001)).toMatchObject({
			itemUid: U.source,
			revision: expect.any(Number),
			schedule: {
				[L.sourceClock]: {
					remainingMs: 12_345,
				},
			},
			location: {
				space: 2,
				position: {
					x: 4,
					y: 2,
				},
			},
		});
		expect(result.after.items.find((item) => item.id === R.source.id)?.revision).not.toEqual(
			result.before.items[0].revision,
		);
		expect(result.after.currentSpace).toBe(1);
		expect(result.after.previousSpace).toBe(2);
		expect(result.after.items.find((item) => item.id === 1002)?.revision).toBeGreaterThan(
			10000,
		);
	});

	it("keeps replacement and generated items at the receiver origin while transporting the source", async () => {
		const config = makeConfig({
			rule: {
				uid: L.replaceOutput,
				on: "receive" as const,
				selector: {
					type: "any",
				},
				dragged: {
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
											type: "item",
											subject: "self",
											placement: "drop",
											destination: {
												type: "space",
												spaceUid: U.room7,
											},
										},
									],
								},
							],
						},
					],
				},
				receiver: InteractionBranchSchema.parse({
					type: "roll-set",
					sets: guaranteedInteractionOutput().sets.map((set) => ({
						...set,
						roll: [
							{
								chance: 1 as const,
								outcome: [
									{
										type: "replace",
										itemUid: U.result,
									},
								],
							},
							...readOutcomeRollsFn(set),
						],
					})),
				}),
			},
		});
		const result = await Effect.runPromise(
			attemptInteractionFx({
				config,
				checkpoint: interactionCheckpointFn(makeState()),
			}),
		);
		expect(result.attempt.kind).toBe("interaction");
		expect(result.after.items.find((item) => item.itemUid === U.result)).toMatchObject({
			itemUid: U.result,
			location: {
				space: 1,
				position: {
					x: 3,
					y: 0,
				},
			},
		});
		const output = result.after.items.find((item) => item.itemUid === U.output);
		expect(output?.location).toMatchObject({
			space: 1,
		});
		if (output !== undefined) {
			expect(
				Math.abs(output.location.position.x - 3) + Math.abs(output.location.position.y),
			).toBe(1);
		}
		expect(result.after.items.find((item) => item.id === 1001)?.location).toMatchObject({
			space: 2,
		});
	});

	it("removes the receiver and emits its outcome from the vacated receiver cell", async () => {
		const config = makeConfig({
			rule: {
				uid: L.removeReceiver,
				on: "receive" as const,
				selector: {
					type: "any",
				},
				dragged: {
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
											type: "item",
											subject: "self",
											placement: "drop",
											destination: {
												type: "space",
												spaceUid: U.room7,
											},
										},
									],
								},
							],
						},
					],
				},
				receiver: InteractionBranchSchema.parse({
					type: "roll-set",
					sets: guaranteedInteractionOutput().sets.map((set) => ({
						...set,
						roll: [
							{
								chance: 1 as const,
								outcome: [
									{
										type: "remove",
									},
								],
							},
							...readOutcomeRollsFn(set),
						],
					})),
				}),
			},
		});
		const result = await Effect.runPromise(
			attemptInteractionFx({
				config,
				checkpoint: interactionCheckpointFn(makeState()),
			}),
		);
		expect(result.attempt.kind).toBe("interaction");
		expect(result.after.items.some((item) => item.id === 1002)).toBe(false);
		expect(result.after.items.find((item) => item.itemUid === U.output)?.location).toEqual({
			space: 1,
			position: {
				x: 3,
				y: 0,
			},
		});
	});

	it("preserves Inventory contents and paid production when its owner travels", async () => {
		const config = makeConfig();

		config.items[U.source].production = {
			lines: [
				{
					uid: L.paidLine,
					title: "line",
					description: "line",
					input: [
						{
							type: "materials",
							query: {
								distance: "close",
								selector: {
									type: "item",
									itemUid: U.blocker,
								},
							},
							quantity: 1,
						},
					],
					outcome: {
						type: "sequence",
						outcome: [],
					},
					runtimeMs: 1_000,
					ui: "default",
				},
			],
		};
		const state = makeState();
		const inventory = R.sourceInventory;
		state.spaces.push({
			id: inventory,
			ownerId: R.source.id,
			creatingDef: U.home,
			activeDef: U.home,
		});
		state.items.push(boardItem(R.stock, U.blocker, 0, inventory));
		state.jobs.push({
			id: 3001,
			durationMs: 1000,
			remainingMs: 1000,
			ownerItemId: 1001,
			productionUid: L.paidLine,
		});
		const result = await Effect.runPromise(
			attemptInteractionFx({
				config,
				checkpoint: interactionCheckpointFn(state),
			}),
		);
		expect(result.attempt.kind).toBe("interaction");
		expect(result.after.items.find((item) => item.id === R.stock.id)).toEqual(
			result.before.items.find((item) => item.id === R.stock.id),
		);
		expect(
			result.after.spaces.find(
				(row) => row.ownerId === R.source.id && row.creatingDef === U.home,
			)?.id,
		).toBe(inventory);
		expect(result.after.spaces).toEqual(result.before.spaces);
		expect(result.after.jobs).toEqual(result.before.jobs);
		expect(result.after.items.find((item) => item.id === 1001)?.location).toMatchObject({
			space: 2,
		});
	});

	it("rolls back successful transport and receiver replacement when later item outcomes cannot fit", async () => {
		const config = makeConfig({
			rule: {
				uid: L.rollbackOutput,
				on: "receive" as const,
				selector: {
					type: "any",
				},
				dragged: {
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
											type: "item",
											subject: "self",
											placement: "drop",
											destination: "previous",
										},
									],
								},
							],
						},
					],
				},
				receiver: InteractionBranchSchema.parse({
					type: "roll-set",
					sets: guaranteedInteractionOutput({
						quantity: 9,
					}).sets.map((set) => ({
						...set,
						roll: [
							{
								chance: 1 as const,
								outcome: [
									{
										type: "replace",
										itemUid: U.result,
									},
								],
							},
							...readOutcomeRollsFn(set),
						],
					})),
				}),
			},
		});
		const result = await Effect.runPromise(
			attemptInteractionFx({
				config,
				checkpoint: interactionCheckpointFn({
					...makeState(),
					previousSpace: 2,
				}),
			}),
		);
		expect(result.attempt).toMatchObject({
			kind: "reject",
			reason: "blocked",
		});
		expect(result.after).toEqual(result.before);
	});

	it("rolls back transport, target replacement and outcomes when the destination is full", async () => {
		const config = makeConfig({
			rule: {
				uid: L.fullDestination,
				on: "receive" as const,
				selector: {
					type: "any",
				},
				dragged: {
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
											type: "item",
											subject: "self",
											placement: "drop",
											destination: "previous",
										},
									],
								},
							],
						},
					],
				},
				receiver: InteractionBranchSchema.parse({
					type: "roll-set",
					sets: guaranteedInteractionOutput().sets.map((set) => ({
						...set,
						roll: [
							{
								chance: 1 as const,
								outcome: [
									{
										type: "replace",
										itemUid: U.result,
									},
								],
							},
							...readOutcomeRollsFn(set),
						],
					})),
				}),
			},
		});
		const state = {
			...makeState(),
			previousSpace: 2,
		};
		const blockers = [
			{
				id: 1101,
				revision: 2101,
				x: 0,
				y: 0,
			},
			{
				id: 1102,
				revision: 2102,
				x: 1,
				y: 0,
			},
			{
				id: 1103,
				revision: 2103,
				x: 2,
				y: 0,
			},
			{
				id: 1104,
				revision: 2104,
				x: 3,
				y: 0,
			},
			{
				id: 1105,
				revision: 2105,
				x: 0,
				y: 1,
			},
			{
				id: 1106,
				revision: 2106,
				x: 1,
				y: 1,
			},
			{
				id: 1107,
				revision: 2107,
				x: 2,
				y: 1,
			},
			{
				id: 1108,
				revision: 2108,
				x: 3,
				y: 1,
			},
		];
		for (const blocker of blockers)
			state.items.push(boardItem(blocker, U.blocker, blocker.x, 2, blocker.y));
		const result = await Effect.runPromise(
			attemptInteractionFx({
				config,
				checkpoint: interactionCheckpointFn(state),
			}),
		);
		expect(result.attempt).toMatchObject({
			kind: "reject",
			reason: "blocked",
		});
		expect(result.after).toEqual(result.before);
	});

	it("executes an explicit source interaction instead of the receiver transport", async () => {
		const config = makeConfig();
		config.items[U.source].interactions = [
			{
				uid: L.explicitSource,
				on: "apply" as const,
				selector: {
					type: "item",
					itemUid: U.target,
				},
				dragged: {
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
		];
		const result = await Effect.runPromise(
			attemptInteractionFx({
				config,
				checkpoint: interactionCheckpointFn(makeState()),
			}),
		);
		expect(result.attempt.kind).toBe("interaction");
		expect(result.after.items.some((item) => item.id === 1001)).toBe(false);
	});

	it("does not fall back to receiver transport or swap when the explicit source interaction rejects", async () => {
		const config = makeConfig();
		config.items[U.source].interactions = [
			{
				uid: L.rejectSource,
				on: "apply" as const,
				selector: {
					type: "item",
					itemUid: U.target,
				},
				dragged: InteractionBranchSchema.parse({
					type: "roll-set",
					sets: guaranteedInteractionOutput({
						quantity: 100,
					}).sets.map((set) => ({
						...set,
						roll: [
							...readOutcomeRollsFn(set),
							{
								chance: 1 as const,
								outcome: [
									{
										type: "item",
										subject: "self",
										placement: "drop",
									},
								],
							},
						],
					})),
				}),
			},
		];
		const state = makeState();
		const result = await Effect.runPromise(
			attemptInteractionFx({
				config,
				checkpoint: interactionCheckpointFn(state),
			}),
		);
		expect(result.attempt).toMatchObject({
			kind: "reject",
			reason: "blocked",
		});
		expect(result.after).toEqual(result.before);
	});
});
