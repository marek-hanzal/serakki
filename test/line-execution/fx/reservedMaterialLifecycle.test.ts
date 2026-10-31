import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import {
	constantConditions,
	constantLineConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import { useGameFx } from "~test/support/useGameFx";
import { bufferInputMaterialForTestFx } from "~test/support/bufferInputMaterialForTestFx";
import { startLineFx } from "~test/line-execution/support/startLineTestFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { runTickRuntimeByFx } from "~test/game-tick/support/runTickRuntimeByFx";

const base = (id: string) => ({
	uid: id,

	title: id,
	description: id,
	ui: "default" as const,
	progress: "default",
	artwork: {
		scale: 0.8,
		materialUid: `artwork:${id}`,
	},
});

const reserveInput = (itemId: string) => ({
	type: "materials" as const,
	query: {
		distance: "far" as const,
		selector: {
			type: "item" as const,
			itemUid: itemId,
		},
	},
	quantity: {
		min: 1,
		max: 1,
	},
	mode: "reserve" as const,
});

const config = GameConfigSchema.parse({
	...constantConditions,
	materials: [
		"producer:employer",
		"producer:worker",
		"item:payload",
		"item:blocker",
	].map((uid) => createTestMaterial(`artwork:${uid}`, `artwork:${uid}`)),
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
		id: "game:reserved-material-lifecycle",
		title: "Reserved material lifecycle",
		board: {
			width: 4,
			height: 2,
		},
	},
	start: {
		time: 720,
		currentSpaceUid: "home",
		initialSpaceUids: [
			"home",
		],
	},
	items: {
		"producer:employer": {
			...base("producer:employer"),
			lines: [
				{
					...constantLineConditions,
					uid: "line:employer:run",
					title: "Run",
					description: "Reserve one worker.",
					input: [
						reserveInput("producer:worker"),
					],
				},
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "line:employer:run",
						lineUid: "line:employer:run",
						runtimeMs: 200,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
		},
		"producer:worker": {
			...base("producer:worker"),
			lines: [
				{
					...constantLineConditions,
					uid: "line:worker:spend",
					title: "Spend",
					description: "Spend one worker unit.",
					input: [
						{
							type: "units" as const,
							query: {
								distance: "self" as const,
								selector: {
									type: "item" as const,
									itemUid: "producer:worker",
								},
							},
							units: {
								from: "self",
								cost: 1,
							},
						},
					],
				},
				{
					...constantLineConditions,
					uid: "line:worker:reserve",
					title: "Reserve",
					description: "Reserve one payload.",
					input: [
						reserveInput("item:payload"),
					],
				},
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "line:worker:spend",
						lineUid: "line:worker:spend",
						runtimeMs: 200,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
					{
						uid: "line:worker:reserve",
						lineUid: "line:worker:reserve",
						runtimeMs: 200,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
			units: {
				amount: 2,
				lines: [],
			},
		},
		"item:payload": {
			...base("item:payload"),
			lines: [],
		},
		"item:blocker": {
			...base("item:blocker"),
			lines: [],
		},
	},
	spaces: [
		{
			uid: "home",
			title: "home",
			width: 4,
			height: 2,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
	],
});

const board = (x: number, y = 0) => ({
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x,
		y,
	},
});

const reserveWorkerFx = Effect.fn("reserveWorkerFx")(function* ({
	employerId,
	workerId,
}: {
	employerId: string;
	workerId: string;
}) {
	const runtime = yield* readRuntimeFx();
	const worker = runtime.items.find((item) => item.id === workerId);
	if (worker === undefined) {
		return yield* Effect.die(new Error("Worker is missing."));
	}
	yield* bufferInputMaterialForTestFx({
		ownerItemId: employerId,
		executionUid: readLineExecutionUidFn({
			type: "production",
			uid: "line:employer:run",
		}),
		inputIndex: 0,
		sourceItemId: worker.id,
		sourceItemRevision: worker.revision,
	});
	const started = yield* startLineFx({
		ownerItemId: employerId,
		executionUid: readLineExecutionUidFn({
			type: "production",
			uid: "line:employer:run",
		}),
	});
	if (started.type !== "started") return yield* Effect.die(new Error("Employer did not start."));
	return started.job;
});

describe("reserved material lifecycle", () => {
	it("returns one partially spent impure item with the same identity and unit state", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const employer = yield* spawnItemFx({
					id: "runtime:employer",
					itemUid: "producer:employer",
					location: board(0),
				});
				const worker = yield* spawnItemFx({
					id: "runtime:worker",
					itemUid: "producer:worker",
					location: board(1),
				});
				yield* startLineFx({
					ownerItemId: worker.id,
					executionUid: readLineExecutionUidFn({
						type: "production",
						uid: "line:worker:spend",
					}),
				});
				yield* runTickRuntimeByFx({
					elapsedMs: 200,
				});
				const job = yield* reserveWorkerFx({
					employerId: employer.id,
					workerId: worker.id,
				});
				const reserved = yield* readRuntimeFx();
				yield* runTickRuntimeByFx({
					elapsedMs: 200,
				});
				const store = yield* RuntimeStoreFx;
				const transition = yield* store.read;
				return {
					completed: transition.runtime,
					events: transition.events,
					job,
					reserved,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);

		expect(result.reserved.items.find((item) => item.id === "runtime:worker")).toMatchObject({
			remainingUnits: 1,
			location: {
				scope: "reserved",
				jobId: result.job.id,
				inputIndex: 0,
			},
		});
		expect(result.completed.items.find((item) => item.id === "runtime:worker")).toMatchObject({
			remainingUnits: 1,
			location: expect.objectContaining({
				scope: "board",
			}),
		});
		const returnedWorker = result.completed.items.find((item) => item.id === "runtime:worker");
		if (returnedWorker === undefined) throw new Error("Expected returned worker.");
		expect(result.events).toContainEqual({
			type: GameEventEnumSchema.enum.ItemPlaced,
			itemId: returnedWorker.id,
			itemUid: "producer:worker",
			originItemId: "runtime:employer",
			previousLocation: {
				scope: "reserved",
				jobId: result.job.id,
				inputIndex: 0,
			},
			location: returnedWorker.location,
		});
	});
});

it("keeps the whole completion blocked when an impure reservation has no exclusive cell", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			const employer = yield* spawnItemFx({
				id: "runtime:employer",
				itemUid: "producer:employer",
				location: board(0),
			});
			const worker = yield* spawnItemFx({
				id: "runtime:worker",
				itemUid: "producer:worker",
				location: board(1),
			});
			const payload = yield* spawnItemFx({
				id: "runtime:payload",
				itemUid: "item:payload",
				location: board(2),
			});
			yield* bufferInputMaterialForTestFx({
				ownerItemId: worker.id,
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "line:worker:reserve",
				}),
				inputIndex: 0,
				sourceItemId: payload.id,
				sourceItemRevision: payload.revision,
			});
			const job = yield* reserveWorkerFx({
				employerId: employer.id,
				workerId: worker.id,
			});
			for (const [index, location] of [
				board(1),
				board(2),
				board(3),
				board(0, 1),
				board(1, 1),
				board(2, 1),
				board(3, 1),
			].entries()) {
				yield* spawnItemFx({
					id: `runtime:blocker:${index}`,
					itemUid: "item:blocker",
					location,
				});
			}
			yield* runTickRuntimeByFx({
				elapsedMs: 200,
			});
			return {
				job,
				runtime: yield* readRuntimeFx(),
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);

	expect(result.runtime.jobs).toEqual([
		expect.objectContaining({
			id: result.job.id,
			remainingMs: 0,
		}),
	]);
	expect(result.runtime.items.find((item) => item.id === "runtime:worker")?.location).toEqual({
		scope: "reserved",
		jobId: result.job.id,
		inputIndex: 0,
	});
	expect(
		result.runtime.items.find((item) => item.id === "runtime:payload")?.location,
	).toMatchObject({
		scope: "input",
		ownerItemId: "runtime:worker",
	});
});
