import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { constantLineConditions } from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import {
	createInteractionTestConfig,
	guaranteedInteractionOutput,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import { useGameFx } from "~test/support/useGameFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import { applyReceiveItemsFx } from "~/item-apply-receive/fx/applyReceiveItemsFx";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";

const makeConfig = (
	binding: createInteractionTestConfig.Binding = {
		rule: {
			uid: "interaction:9df6d262deba3c104b91096e",
			on: "receive" as const,
			selector: {
				type: "any",
			},
			dragged: [
				{
					lineUid: "interaction-line:9df6d262deba3c104b91096e:dragged",
					weight: 1,
				},
			],
		},
		lines: [
			{
				uid: "interaction-line:9df6d262deba3c104b91096e:dragged",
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
												spaceUid: "room-7",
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
			},
		],
	},
) => {
	const config = createInteractionTestConfig({
		lines: [
			{
				uid: "interaction-line:8b7094a5340c2ff01d84ffc2:dragged",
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
			},
		],
		rule: {
			uid: "interaction:8b7094a5340c2ff01d84ffc2",
			on: "apply" as const,
			selector: {
				type: "item",
				itemUid: "target",
			},
			dragged: [
				{
					lineUid: "interaction-line:8b7094a5340c2ff01d84ffc2:dragged",
					weight: 1,
				},
			],
		},
	});
	delete config.items.source.interactions;
	config.items.target.interactions = [
		binding.rule,
	];
	config.items.target.lines.push(...binding.lines);
	return config;
};

const boardItem = (
	id: string,
	itemId: string,
	x: number,
	space = readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	y = 0,
) => ({
	id,
	itemUid: itemId,
	location: {
		scope: "board" as const,
		space,
		position: {
			x,
			y,
		},
	},
});

const makeState = (): StateSchema.Type => ({
	cheats: {
		enabled: false,
		everEnabled: false,
		speedUpGameplay: false,
	},
	time: 720,
	currentSpace: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	spaceUidByInstance: {
		[readSpaceInstanceIdFn({
			spaceUid: "home",
		})]: "home",
		[readSpaceInstanceIdFn({
			spaceUid: "room-7",
		})]: "room-7",
		[readSpaceInstanceIdFn({
			spaceUid: "room-9",
		})]: "room-9",
	},
	items: [
		boardItem("runtime:source", "source", 0),
		boardItem("runtime:target", "target", 3),
	],
	jobQueue: [],
	jobs: [],
});

const attemptFx = (drop = false) =>
	Effect.gen(function* () {
		const before = yield* readRuntimeFx();
		const source = before.items.find((item) => item.id === "runtime:source")!;
		const target = before.items.find((item) => item.id === "runtime:target")!;
		if (source.location.scope !== "board" || target.location.scope !== "board") {
			return yield* Effect.die(new Error("Expected Board participants"));
		}
		const attempt = drop
			? yield* Effect.result(
					dropItemFx({
						kind: "exact",
						source: {
							itemId: source.id,
							revision: source.revision,
							location: source.location,
						},
						target: {
							kind: "slot",
							location: target.location,
							occupant: {
								itemId: target.id,
								revision: target.revision,
							},
						},
					}),
				)
			: yield* Effect.result(
					applyReceiveItemsFx({
						sourceItemId: source.id,
						sourceRevision: source.revision,
						targetItemId: target.id,
						targetRevision: target.revision,
					}),
				);
		return {
			before,
			after: yield* readRuntimeFx(),
			attempt,
		};
	});

describe("receiver-owned Space interaction", () => {
	it.each([
		{
			type: "space",
			spaceUid: "home",
		},
		"previous",
	] as const)(
		"drops from the actual destination center despite a portal-like Item (%s), independently of the viewed Space",
		(returnSpace) => {
			const config = makeConfig();
			config.meta.board = {
				width: 8,
				height: 4,
			};
			for (const space of config.spaces) Object.assign(space, config.meta.board);
			config.items.blocker.interactions = [
				{
					uid: "interaction:865fd0c32d64feffe9c7e251",
					on: "receive" as const,
					selector: {
						type: "any",
					},
					dragged: [
						{
							lineUid: "interaction-line:865fd0c32d64feffe9c7e251:dragged",
							weight: 1,
						},
					],
				},
			];
			config.items.blocker.lines.push({
				uid: "interaction-line:865fd0c32d64feffe9c7e251:dragged",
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
											destination: returnSpace,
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
			config.items.output.interactions = [
				{
					uid: "interaction:8d4a328ab12b0a2034747e84",
					on: "receive" as const,
					selector: {
						type: "any",
					},
					dragged: [
						{
							lineUid: "interaction-line:8d4a328ab12b0a2034747e84:dragged",
							weight: 1,
						},
					],
				},
			];
			config.items.output.lines.push({
				uid: "interaction-line:8d4a328ab12b0a2034747e84:dragged",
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
											destination: "previous",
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
			const state = makeState();
			state.currentSpace = readSpaceInstanceIdFn({
				spaceUid: "room-9",
			});
			state.items.push(
				boardItem(
					"return",
					"blocker",
					0,
					readSpaceInstanceIdFn({
						spaceUid: "room-7",
					}),
				),
			);
			state.items.push(
				boardItem(
					"other-return",
					"output",
					7,
					readSpaceInstanceIdFn({
						spaceUid: "room-7",
					}),
					3,
				),
			);
			// Different receiving Lines must not influence the explicit destination origin.
			if (returnSpace === "previous") delete config.items.output.interactions;
			const result = Effect.runSync(
				attemptFx().pipe(
					useGameFx({
						config,
						state,
					}),
				),
			);
			expect(result.attempt._tag).toBe("Success");
			expect(
				result.after.items.find((item) => item.id === "runtime:source")?.location,
			).toEqual({
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "room-7",
				}),
				position: {
					x: 4,
					y: 2,
				},
			});
			expect(result.after.currentSpace).toBe(
				readSpaceInstanceIdFn({
					spaceUid: "room-9",
				}),
			);
			expect(result.after.previousSpace).toBeUndefined();
		},
	);

	it("rejects Previous Space without history before target effects or outcomes and never swaps", () => {
		const result = Effect.runSync(
			attemptFx(true).pipe(
				useGameFx({
					config: makeConfig({
						rule: {
							uid: "interaction:329baa2d2d75fa929bc6c954",
							on: "receive" as const,
							selector: {
								type: "any",
							},
							dragged: [
								{
									lineUid: "interaction-line:329baa2d2d75fa929bc6c954:dragged",
									weight: 1,
								},
							],
							receiver: [
								{
									lineUid: "interaction-line:329baa2d2d75fa929bc6c954:target",
									weight: 1,
								},
							],
						},
						lines: [
							{
								uid: "interaction-line:329baa2d2d75fa929bc6c954:dragged",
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
															destination: "previous",
															enable: "condition:always",
															disable: "condition:never",
														},
													],
												},
											],
										},
									],
								},
							},
							{
								uid: "interaction-line:329baa2d2d75fa929bc6c954:target",
								title: "target Apply/Receive",
								enable: "condition:always",
								disable: "condition:never",
								input: [],
								outcome: OutcomeTableSchema.parse({
									type: "roll-set",
									sets: guaranteedInteractionOutput().sets.map((set) => ({
										...set,
										roll: [
											{
												chance: 1 as const,
												outcome: [
													{
														type: "replace",
														itemUid: "result",
														enable: "condition:always",
														disable: "condition:never",
													},
												],
											},
											...readOutcomeRollsFn(set),
										],
									})),
								}),
							},
						],
					}),
					state: makeState(),
				}),
			),
		);
		expect(result.attempt).toMatchObject({
			_tag: "Success",
			success: {
				kind: "reject",
				reason: "blocked",
			},
		});
		expect(result.after).toBe(result.before);
	});

	it.each([
		{
			type: "space",
			spaceUid: "room-7",
		},
		"previous",
	] as const)("transports to %s with its lifetime, without player navigation", (space) => {
		const config = makeConfig({
			rule: {
				uid: "interaction:eb88d67dde2a6fa5959d0904",
				on: "receive" as const,
				selector: {
					type: "any",
				},
				dragged: [
					{
						lineUid: "interaction-line:eb88d67dde2a6fa5959d0904:dragged",
						weight: 1,
					},
				],
			},
			lines: [
				{
					uid: "interaction-line:eb88d67dde2a6fa5959d0904:dragged",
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
												destination: space,
												enable: "condition:always",
												disable: "condition:never",
											},
										],
									},
								],
							},
						],
					},
				},
			],
		});
		config.meta.board = {
			width: 8,
			height: 4,
		};
		for (const space of config.spaces) Object.assign(space, config.meta.board);
		config.items.source.lifetime = {
			durationMs: 100_000,
			lines: [],
		};
		const state = makeState();
		state.previousSpace = readSpaceInstanceIdFn({
			spaceUid: "room-7",
		});
		state.items[0]!.interactionSequence = 9;
		state.items[1]!.interactionSequence = 5;
		state.items[0]!.schedule = {
			remainingDurationMs: 12_345,
		};
		const result = Effect.runSync(
			attemptFx(true).pipe(
				useGameFx({
					config,
					state,
				}),
			),
		);
		expect(result.attempt._tag === "Success").toBe(true);
		expect(result.after.items.find((item) => item.id === "runtime:source")).toMatchObject({
			item: {
				uid: "source",
			},
			interactionSequence: 9,

			schedule: {
				remainingDurationMs: 12_345,
			},
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "room-7",
				}),
				position: {
					x: 4,
					y: 2,
				},
			},
		});
		expect(result.after.currentSpace).toBe(
			readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
		);
		expect(result.after.previousSpace).toBe(
			readSpaceInstanceIdFn({
				spaceUid: "room-7",
			}),
		);
		expect(
			result.after.items.find((item) => item.id === "runtime:target")?.interactionSequence,
		).toBe(6);
	});

	it("keeps replacement and generated items at the receiver origin while transporting the source", () => {
		const config = makeConfig({
			rule: {
				uid: "interaction:fa6ba5c300e80f5710443b93",
				on: "receive" as const,
				selector: {
					type: "any",
				},
				dragged: [
					{
						lineUid: "interaction-line:fa6ba5c300e80f5710443b93:dragged",
						weight: 1,
					},
				],
				receiver: [
					{
						lineUid: "interaction-line:fa6ba5c300e80f5710443b93:target",
						weight: 1,
					},
				],
			},
			lines: [
				{
					uid: "interaction-line:fa6ba5c300e80f5710443b93:dragged",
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
													spaceUid: "room-7",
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
				},
				{
					uid: "interaction-line:fa6ba5c300e80f5710443b93:target",
					title: "target Apply/Receive",
					enable: "condition:always",
					disable: "condition:never",
					input: [],
					outcome: OutcomeTableSchema.parse({
						type: "roll-set",
						sets: guaranteedInteractionOutput().sets.map((set) => ({
							...set,
							roll: [
								{
									chance: 1 as const,
									outcome: [
										{
											type: "replace",
											itemUid: "result",
											enable: "condition:always",
											disable: "condition:never",
										},
									],
								},
								...readOutcomeRollsFn(set),
							],
						})),
					}),
				},
			],
		});
		const result = Effect.runSync(
			attemptFx().pipe(
				useGameFx({
					config,
					state: makeState(),
				}),
			),
		);
		expect(result.attempt._tag === "Success").toBe(true);
		expect(result.after.items.find((item) => item.item.uid === "result")).toMatchObject({
			item: {
				uid: "result",
			},
			location: {
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				position: {
					x: 3,
					y: 0,
				},
			},
		});
		const output = result.after.items.find((item) => item.item.uid === "output");
		expect(output?.location).toMatchObject({
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
		});
		if (output?.location.scope === "board") {
			expect(
				Math.abs(output.location.position.x - 3) + Math.abs(output.location.position.y),
			).toBe(1);
		}
		expect(
			result.after.items.find((item) => item.id === "runtime:source")?.location,
		).toMatchObject({
			space: readSpaceInstanceIdFn({
				spaceUid: "room-7",
			}),
		});
	});

	it("removes the receiver and emits its outcome from the vacated receiver cell", () => {
		const config = makeConfig({
			rule: {
				uid: "interaction:965c3f1d98158adfc7502ee3",
				on: "receive" as const,
				selector: {
					type: "any",
				},
				dragged: [
					{
						lineUid: "interaction-line:965c3f1d98158adfc7502ee3:dragged",
						weight: 1,
					},
				],
				receiver: [
					{
						lineUid: "interaction-line:965c3f1d98158adfc7502ee3:target",
						weight: 1,
					},
				],
			},
			lines: [
				{
					uid: "interaction-line:965c3f1d98158adfc7502ee3:dragged",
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
													spaceUid: "room-7",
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
				},
				{
					uid: "interaction-line:965c3f1d98158adfc7502ee3:target",
					title: "target Apply/Receive",
					enable: "condition:always",
					disable: "condition:never",
					input: [],
					outcome: OutcomeTableSchema.parse({
						type: "roll-set",
						sets: guaranteedInteractionOutput().sets.map((set) => ({
							...set,
							roll: [
								{
									chance: 1 as const,
									outcome: [
										{
											type: "remove",
											enable: "condition:always",
											disable: "condition:never",
										},
									],
								},
								...readOutcomeRollsFn(set),
							],
						})),
					}),
				},
			],
		});
		const result = Effect.runSync(
			attemptFx().pipe(
				useGameFx({
					config,
					state: makeState(),
				}),
			),
		);
		expect(result.attempt._tag === "Success").toBe(true);
		expect(result.after.items.some((item) => item.id === "runtime:target")).toBe(false);
		expect(result.after.items.find((item) => item.item.uid === "output")?.location).toEqual({
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			position: {
				x: 3,
				y: 0,
			},
		});
	});

	it("preserves buffered material ownership and queued production when its owner travels", () => {
		const config = makeConfig();
		config.items.source.lines = [
			{
				...constantLineConditions,
				uid: "line",
				title: "line",
				description: "line",
				enable: "condition:always",

				input: [
					{
						type: "materials",
						query: {
							distance: "close",
							selector: {
								type: "item",
								itemUid: "blocker",
							},
						},
						quantity: 1,
						mode: "reserve",
					},
				],
			},
		];
		config.items.source.production = {
			maxQueueSize: config.items.source.production?.maxQueueSize ?? 1,
			lines: [
				{
					uid: "line",
					lineUid: "line",
					runtimeMs: 1_000,
					default: false,
					ui: "default",
					show: "condition:always",
					hide: "condition:never",
				},
			],
		};
		const state = makeState();
		state.items.push({
			id: "buffer",
			itemUid: "blocker",
			location: {
				scope: "input",
				ownerItemId: "runtime:source",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line",
				}),
				inputIndex: 0,
			},
		});
		state.jobQueue.push({
			id: "request",
			ownerItemId: "runtime:source",
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "line",
			}),
		});
		const result = Effect.runSync(
			attemptFx().pipe(
				useGameFx({
					config,
					state,
				}),
			),
		);
		expect(result.attempt._tag === "Success").toBe(true);
		expect(result.after.items.find((item) => item.id === "buffer")).toEqual(
			result.before.items.find((item) => item.id === "buffer"),
		);
		expect(result.after.jobQueue).toEqual(result.before.jobQueue);
		expect(
			result.after.items.find((item) => item.id === "runtime:source")?.location,
		).toMatchObject({
			space: readSpaceInstanceIdFn({
				spaceUid: "room-7",
			}),
		});
	});

	it.each([
		"previous",
	] as const)(
		"rolls back successful transport and receiver replacement when later item outcomes cannot fit (%s)",
		(space) => {
			const config = makeConfig({
				rule: {
					uid: "interaction:57132342adc0ed50fac6e74a",
					on: "receive" as const,
					selector: {
						type: "any",
					},
					dragged: [
						{
							lineUid: "interaction-line:57132342adc0ed50fac6e74a:dragged",
							weight: 1,
						},
					],
					receiver: [
						{
							lineUid: "interaction-line:57132342adc0ed50fac6e74a:target",
							weight: 1,
						},
					],
				},
				lines: [
					{
						uid: "interaction-line:57132342adc0ed50fac6e74a:dragged",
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
													destination: space,
													enable: "condition:always",
													disable: "condition:never",
												},
											],
										},
									],
								},
							],
						},
					},
					{
						uid: "interaction-line:57132342adc0ed50fac6e74a:target",
						title: "target Apply/Receive",
						enable: "condition:always",
						disable: "condition:never",
						input: [],
						outcome: OutcomeTableSchema.parse({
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
												itemUid: "result",
												enable: "condition:always",
												disable: "condition:never",
											},
										],
									},
									...readOutcomeRollsFn(set),
								],
							})),
						}),
					},
				],
			});
			const result = Effect.runSync(
				attemptFx().pipe(
					useGameFx({
						config,
						state: {
							...makeState(),
							previousSpace: readSpaceInstanceIdFn({
								spaceUid: "room-7",
							}),
						},
					}),
				),
			);
			expect(result.attempt._tag === "Failure").toBe(true);
			expect(result.after).toEqual(result.before);
		},
	);

	it.each([
		"previous",
	] as const)(
		"rolls back transport, target replacement and outcomes when the destination is full (%s)",
		(space) => {
			const config = makeConfig({
				rule: {
					uid: "interaction:a6e4aa7593c8351af0a63fbe",
					on: "receive" as const,
					selector: {
						type: "any",
					},
					dragged: [
						{
							lineUid: "interaction-line:a6e4aa7593c8351af0a63fbe:dragged",
							weight: 1,
						},
					],
					receiver: [
						{
							lineUid: "interaction-line:a6e4aa7593c8351af0a63fbe:target",
							weight: 1,
						},
					],
				},
				lines: [
					{
						uid: "interaction-line:a6e4aa7593c8351af0a63fbe:dragged",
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
													destination: space,
													enable: "condition:always",
													disable: "condition:never",
												},
											],
										},
									],
								},
							],
						},
					},
					{
						uid: "interaction-line:a6e4aa7593c8351af0a63fbe:target",
						title: "target Apply/Receive",
						enable: "condition:always",
						disable: "condition:never",
						input: [],
						outcome: OutcomeTableSchema.parse({
							type: "roll-set",
							sets: guaranteedInteractionOutput().sets.map((set) => ({
								...set,
								roll: [
									{
										chance: 1 as const,
										outcome: [
											{
												type: "replace",
												itemUid: "result",
												enable: "condition:always",
												disable: "condition:never",
											},
										],
									},
									...readOutcomeRollsFn(set),
								],
							})),
						}),
					},
				],
			});
			const state = {
				...makeState(),
				previousSpace: readSpaceInstanceIdFn({
					spaceUid: "room-7",
				}),
			};
			for (let y = 0; y < 2; y++)
				for (let x = 0; x < 4; x++)
					state.items.push(
						boardItem(
							`blocker:${x}:${y}`,
							"blocker",
							x,
							readSpaceInstanceIdFn({
								spaceUid: "room-7",
							}),
							y,
						),
					);
			const result = Effect.runSync(
				attemptFx().pipe(
					useGameFx({
						config,
						state,
					}),
				),
			);
			expect(result.attempt._tag === "Failure").toBe(true);
			expect(result.after).toEqual(result.before);
		},
	);

	it("executes an explicit source interaction instead of the receiver transport", () => {
		const config = makeConfig();
		config.items.source.interactions = [
			{
				uid: "interaction:870f74f02a90cccd8c370097",
				on: "apply" as const,
				selector: {
					type: "item",
					itemUid: "target",
				},
				dragged: [
					{
						lineUid: "interaction-line:870f74f02a90cccd8c370097:dragged",
						weight: 1,
					},
				],
			},
		];
		config.items.source.lines.push({
			uid: "interaction-line:870f74f02a90cccd8c370097:dragged",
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
		const result = Effect.runSync(
			attemptFx(true).pipe(
				useGameFx({
					config,
					state: makeState(),
				}),
			),
		);
		expect(result.attempt._tag === "Success").toBe(true);
		expect(result.after.items.some((item) => item.id === "runtime:source")).toBe(false);
	});

	it("does not fall back to receiver transport or swap when the explicit source interaction rejects", () => {
		const config = makeConfig();
		config.items.source.interactions = [
			{
				uid: "interaction:d5b8da35c6400ddea70ab460",
				on: "apply" as const,
				selector: {
					type: "item",
					itemUid: "target",
				},
				dragged: [
					{
						lineUid: "interaction-line:d5b8da35c6400ddea70ab460:dragged",
						weight: 1,
					},
				],
			},
		];
		config.items.source.lines.push({
			uid: "interaction-line:d5b8da35c6400ddea70ab460:dragged",
			title: "dragged Apply/Receive",
			enable: "condition:always",
			disable: "condition:never",
			input: [],
			outcome: OutcomeTableSchema.parse({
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
									enable: "condition:always",
									disable: "condition:never",
								},
							],
						},
					],
				})),
			}),
		});
		const state = makeState();
		const result = Effect.runSync(
			attemptFx(true).pipe(
				useGameFx({
					config,
					state,
				}),
			),
		);
		expect(result.attempt._tag === "Success").toBe(true);
		if (result.attempt._tag === "Success")
			expect(result.attempt.success).toMatchObject({
				kind: "reject",
			});
		expect(result.after).toEqual(result.before);
	});
});
