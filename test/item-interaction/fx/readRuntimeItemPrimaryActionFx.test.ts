import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { readRuntimeItemPrimaryActionFx } from "~/item-interaction/fx/readRuntimeItemPrimaryActionFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { enqueueDefaultLineFx } from "~/production-job/fx/enqueueDefaultLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { startFx } from "~/game-start/fx/startFx";

const config = GameConfigSchema.parse({
	resources: {
		hero: "hero",
	},
	meta: {
		runtime: "mini",
		id: "game:item-primary-action",
		title: "Item primary action",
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
			board: [
				{
					itemUid: "producer",
					x: 0,
					y: 0,
				},
				{
					itemUid: "resource",
					x: 1,
					y: 0,
				},
			],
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
		producer: {
			uid: "producer",

			title: "Producer",
			description: "Produces resources.",
			artwork: {
				scale: 0.8,
				default: [
					"artwork:producer",
				],
			},

			maxQueueSize: 1,
			lines: [
				{
					uid: "line:produce",
					title: "Produce",
					description: "Produce one resource.",
					default: true,
					runtimeMs: 1_000,
					input: [],
					rules: [],
				},
			],
		},
		resource: {
			maxQueueSize: 1,
			lines: [],

			uid: "resource",

			title: "Resource",
			description: "One resource.",
			artwork: {
				scale: 0.8,
				default: [
					"artwork:resource",
				],
			},
		},
	},
});

const runtime = Effect.runSync(
	startFx().pipe(
		useGameFx({
			config,
		}),
	),
);

const producer = runtime.items.find((item) => item.item.uid === "producer");
const resource = runtime.items.find((item) => item.item.uid === "resource");
if (producer === undefined || resource === undefined) {
	throw new Error("Missing fixtures.");
}

describe("readRuntimeItemPrimaryActionFx", () => {
	it("admits default production only when the Common item has lines", () => {
		const item = config.items.producer;
		if (item === undefined) throw new Error("Expected Common fixture.");
		for (const active of [
			false,
			true,
		]) {
			const result = Effect.runSync(
				Effect.gen(function* () {
					const started = yield* startFx();
					const owner = started.items.find(({ item }) => item.uid === "producer");
					if (owner === undefined) throw new Error("Missing Common owner.");
					const action = yield* readRuntimeItemPrimaryActionFx({
						item: owner,
						runtime: started,
					});
					const admission = yield* Effect.result(
						enqueueDefaultLineFx({
							ownerItemId: owner.id,
						}),
					);
					return {
						action,
						admission,
						before: started,
						after: yield* readRuntimeFx(),
					};
				}).pipe(
					useGameFx({
						config: GameConfigSchema.parse({
							...config,
							items: {
								...config.items,
								producer: {
									...item,
									lines: active ? item.lines : [],
								},
							},
						}),
					}),
				),
			);
			if (active) {
				expect(result.action).toEqual({
					kind: "enqueue-default-line",
					lineUid: "line:produce",
					canEnqueue: true,
					queue: {
						available: true,
						capacity: 1,
						used: 0,
					},
				});
				expect(Result.isSuccess(result.admission)).toBe(true);
				expect(result.after.jobQueue).toHaveLength(1);
			} else {
				expect(result.action).toEqual({
					kind: "none",
				});
				expect(Result.isFailure(result.admission)).toBe(true);
				if (Result.isFailure(result.admission))
					expect(result.admission.failure).toMatchObject({
						_tag: "DefaultLineQueueUnavailableError",
					});
				expect(result.after).toEqual(result.before);
			}
		}
	});

	it("enqueues only a valid save-backed default line", () => {
		expect(
			Effect.runSync(
				readRuntimeItemPrimaryActionFx({
					item: producer,
					runtime: {
						...runtime,
						defaultLineByOwnerItemId: {
							[producer.id]: "line:produce",
						},
					},
				}),
			),
		).toEqual({
			kind: "enqueue-default-line",
			lineUid: "line:produce",
			canEnqueue: true,
			queue: {
				available: true,
				capacity: 1,
				used: 0,
			},
		});
		expect(
			Effect.runSync(
				readRuntimeItemPrimaryActionFx({
					item: producer,
					runtime: {
						...runtime,
						defaultLineByOwnerItemId: {
							[producer.id]: "line:missing",
						},
					},
				}),
			),
		).toEqual({
			kind: "none",
		});
		expect(
			Effect.runSync(
				readRuntimeItemPrimaryActionFx({
					item: producer,
					runtime: {
						...runtime,
						defaultLineByOwnerItemId: {
							[producer.id]: null,
						},
					},
				}),
			),
		).toEqual({
			kind: "none",
		});
	});

	it("projects the canonical active-job and waiting-row capacity state", () => {
		expect(
			Effect.runSync(
				readRuntimeItemPrimaryActionFx({
					item: producer,
					runtime: {
						...runtime,
						jobQueue: [
							{
								id: "queue:producer",
								lineUid: "line:produce",
								ownerItemId: producer.id,
							},
						],
					},
				}),
			),
		).toEqual({
			kind: "enqueue-default-line",
			lineUid: "line:produce",
			canEnqueue: false,
			queue: {
				available: false,
				capacity: 1,
				used: 1,
			},
		});
	});
});
