import { Skb2 } from "~/engine-worker/constant/Skb2";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { Cause, Effect, Exit } from "effect";
import { z } from "zod";
import { inspectParityEngineFx, type ParityBinding } from "./parity-engines";
import type { GameEngine } from "~/engine-worker/type/GameEngine";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import type { DropItemCommand } from "~/item-interaction/type/DropItemCommand";
import type { ItemHold } from "~/item-interaction/type/ItemHold";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { BoardItemReference } from "~/item-interaction/type/BoardItemReference";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { NativeCommandReplySchema } from "~/engine-worker/schema/NativeCommandReplySchema";
import { readEngineErrorCodeFn } from "~/engine-worker/fn/readEngineErrorCodeFn";

const expectedEngineErrorCodes: Readonly<Partial<Record<string, number>>> = EngineErrorCode;

export const OutcomeFixtureSchema = z.strictObject({
	config: GameConfigSchema,
	checkpoint: CheckpointSchema,
});
export type OutcomeFixture = z.infer<typeof OutcomeFixtureSchema>;
export type Operation =
	| Extract<
			GameWorkerProtocolSchema.Operation,
			{
				op:
					| "session.preferences"
					| "game.acknowledgeEntry"
					| "cheat.setSpeedUp"
					| "cheat.setWorldTime"
					| "cheat.spawnItem"
					| "cheat.removeItem"
					| "production.start"
					| "production.cancelJob"
					| "simulation.advance"
					| "studio.resetSpace"
					| "studio.relocateItem";
			}
	  >
	| {
			readonly op: "game.start";
			readonly payload: Record<string, never>;
	  }
	| {
			readonly op: "interaction.hold";
			readonly payload: BoardItemReference;
	  }
	| {
			readonly op: "interaction.release";
			readonly payload: ItemHold;
	  }
	| {
			readonly op: "interaction.drop";
			readonly payload: DropItemCommand;
	  }
	| {
			readonly op: "internal.applyReceive";
			readonly payload: {
				readonly sourceItemId: number;
				readonly sourceRevision: number;
				readonly targetItemId: number;
				readonly targetRevision: number;
			};
	  }
	| {
			readonly op: "item.activate";
			readonly payload: {
				readonly origin: {
					readonly kind: "tool";
				};
				readonly item: BoardItemReference;
			};
	  };
export interface TraceStep {
	readonly command: Operation | ((runtime: StateSchema.Type) => Operation);
	readonly errorTag?: string;
	readonly checkFn?: (
		value: unknown,
		checkpoint: CheckpointSchema.Type,
		previous: CheckpointSchema.Type,
		reply: NativeCommandReplySchema.Type,
	) => void;
	readonly checkErrorFn?: (
		checkpoint: CheckpointSchema.Type,
		previous: CheckpointSchema.Type,
		reply: NativeCommandReplySchema.Type,
	) => void;
}
export interface OutcomeTrace {
	readonly name: string;
	readonly fixture: OutcomeFixture;
	readonly fresh?: boolean;
	readonly steps: readonly TraceStep[];
	readonly assertFinal?: (checkpoint: CheckpointSchema.Type) => void;
}
export const startFn = (ownerItemId: number, productionUid: number): Operation => ({
	op: "production.start",
	payload: {
		origin: {
			kind: "tool",
		},
		ownerItemId,
		productionUid,
	},
});
export const advanceFn = (steps: number): Operation => ({
	op: "simulation.advance",
	payload: {
		steps,
	},
});
export const stepFn = (command: TraceStep["command"], errorTag?: string): TraceStep => ({
	command,
	...(errorTag === undefined
		? {}
		: {
				errorTag,
			}),
});
export const itemFn = (runtime: StateSchema.Type, id: number) => {
	const item = runtime.items.find((item) => item.id === id);
	assert.ok(item, `Missing trace Item ${id}`);
	return item;
};
export const referenceFn = (runtime: StateSchema.Type, id: number): BoardItemReference => {
	const item = itemFn(runtime, id);
	return {
		itemId: item.id,
		itemUid: item.itemUid,
		location: item.location,
	};
};
export const addOutcomeLineFn = (
	fixture: OutcomeFixture,
	itemUid: number,
	uid: number,
	outcomes: readonly OutcomeSchema.Type[],
	runtimeMs = 0,
) => {
	const item = fixture.config.items[itemUid];
	assert.ok(item);
	item.production ??= {
		lines: [],
	};
	item.production.lines.push({
		uid,
		title: `Trace ${uid}`,
		ui: "default",
		runtimeMs,
		input: [],
		outcome: {
			type: "sequence",
			outcome: [
				...outcomes,
			],
		},
	});
	return uid;
};
export const wireFn = (value: unknown): unknown =>
	JSON.parse(
		JSON.stringify(value, (_key, entry: unknown) =>
			typeof entry === "number" && Object.is(entry, -0) ? JSON.rawJSON("-0") : entry,
		),
	);
export const hashFn = (value: unknown) =>
	createHash("sha256").update(JSON.stringify(value)).digest("hex");

/** Authored scenarios select finite commands from cold State DTOs; neither host has a JS world. */
export const runOutcomeTracesFx = Effect.fn("runOutcomeTracesFx")(function* (
	traces: readonly OutcomeTrace[],
	bindings: readonly ParityBinding[],
) {
	assert.deepEqual(
		bindings.map((host) => host.name),
		[
			"native",
			"wasm",
		],
	);
	const rows = [];
	const failures: {
		name: string;
		detail: string;
	}[] = [];
	for (const trace of traces) {
		const fixture = OutcomeFixtureSchema.parse(trace.fixture);
		const config = prepareGameConfigFn(fixture.config);
		const preferences = {
			simpleMode: false,
			cheats: false,
		};
		const initial =
			trace.fresh === true
				? {
						kind: "new",
						random: fixture.checkpoint.random,
					}
				: {
						kind: "restore",
						checkpoint: fixture.checkpoint,
					};
		const constructorInput = wireFn({
			config: readCoreGameConfigFn(config),
			preferences,
			initial,
		});
		const captures: unknown[] = [];
		const inspections = {
			native: 0,
			wasm: 0,
		};
		let unstarted = trace.fresh === true;
		const exit = yield* Effect.exit(
			Effect.scoped(
				Effect.gen(function* () {
					const engines: (ParityBinding & {
						engine: GameEngine;
						readCheckpointFn: () => CheckpointSchema.Type;
					})[] = [];
					const initialInspections = [];
					for (const host of bindings) {
						const { binding, name } = host;
						const engine = binding.createFn(binding.encodeFn(constructorInput));
						yield* Effect.addFinalizer(() => Effect.sync(() => engine.free()));
						const readCheckpointFn = () => {
							const raw = binding.decodeFn(engine.snapshot());
							const parsed = CheckpointSchema.parse(raw);
							assert.deepEqual(
								parsed,
								raw,
								trace.name + "/" + name + ": snapshot reader repaired data",
							);
							return parsed;
						};
						const checkpoint = readCheckpointFn();
						if (!unstarted)
							assert.deepEqual(
								checkpoint,
								wireFn(fixture.checkpoint),
								trace.name + "/" + name + ": exact restore input",
							);
						const previous = engines[0];
						if (previous)
							assert.deepEqual(
								checkpoint,
								previous.readCheckpointFn(),
								trace.name + ": independent host initialization",
							);
						initialInspections.push(
							yield* inspectParityEngineFx(host, engine, checkpoint, unstarted),
						);
						inspections[name]++;
						engines.push({
							...host,
							engine,
							readCheckpointFn,
						});
					}
					assert.deepEqual(
						initialInspections[0],
						initialInspections[1],
						trace.name + ": initial inspectors",
					);
					const primary = engines[0];
					assert.ok(primary);
					const operations = [];
					for (const [index, step] of trace.steps.entries()) {
						const previous = primary.readCheckpointFn();
						const operation =
							typeof step.command === "function"
								? step.command(previous.state)
								: step.command;
						const label = trace.name + "[" + index + "] " + operation.op;
						const replies = [];
						const checkpoints = [];
						const integrity = [];
						for (const host of engines) {
							const { binding, engine, readCheckpointFn } = host;
							const raw = binding.decodeFn(
								engine.command(
									binding.encodeFn({
										op: Skb2.Command[operation.op],
										payload: operation.payload,
									}),
								),
							);
							const reply = NativeCommandReplySchema.parse(raw);
							assert.deepEqual(
								reply,
								raw,
								label + "/" + host.name + ": reply reader repaired data",
							);
							const checkpoint = readCheckpointFn();
							assert.equal(
								reply.sequence,
								checkpoint.sequence,
								label + ": complete sequence",
							);
							assert.equal(
								reply.identityCursor,
								checkpoint.identityCursor,
								label + ": outside-rollback cursor",
							);
							assert.ok(
								checkpoint.identityCursor >= previous.identityCursor,
								label + ": cursor cannot rewind",
							);
							if (step.errorTag !== undefined) {
								assert.equal(
									reply.outcome.kind,
									"error",
									label + ": expected refusal",
								);
								if (reply.outcome.kind === "error") {
									const expected = expectedEngineErrorCodes[step.errorTag];
									assert.ok(expected, label + ": unspecified error code");
									assert.equal(
										readEngineErrorCodeFn(reply.outcome.error),
										expected,
										label + ": numeric refusal code",
									);
								}
								assert.equal(
									checkpoint.sequence,
									previous.sequence,
									label + ": refused write published",
								);
								assert.deepEqual(
									checkpoint.state,
									previous.state,
									label + ": refused write changed world",
								);
								assert.deepEqual(
									checkpoint.random,
									previous.random,
									label + ": refused write changed random stream",
								);
							} else
								assert.equal(
									reply.outcome.kind,
									"ok",
									label + ": unexpected refusal",
								);
							if (operation.op === "game.start" && reply.outcome.kind === "ok")
								unstarted = false;
							const { coreMs: _coreMs, ...semantic } = reply;
							replies.push(semantic);
							checkpoints.push(checkpoint);
							integrity.push(
								yield* inspectParityEngineFx(host, engine, checkpoint, unstarted),
							);
							inspections[host.name]++;
						}
						assert.deepEqual(
							replies[0],
							replies[1],
							label + ": complete result/error fields and ordered events",
						);
						assert.deepEqual(
							checkpoints[0],
							checkpoints[1],
							label + ": complete world/RNG/cursor/revisions/holds",
						);
						assert.deepEqual(integrity[0], integrity[1], label + ": inspectors");
						const reply = replies[0],
							checkpoint = checkpoints[0];
						assert.ok(reply && checkpoint);
						if (reply.outcome.kind === "error")
							step.checkErrorFn?.(checkpoint, previous, reply);
						else step.checkFn?.(reply.outcome.result, checkpoint, previous, reply);
						if (operation.op === "session.preferences" && reply.outcome.kind === "ok") {
							preferences.simpleMode = operation.payload.simpleMode;
							preferences.cheats = operation.payload.cheats;
						}
						captures.push({
							command: wireFn(operation),
							reply: wireFn(reply),
							checkpoint: wireFn(checkpoint),
							inspection: integrity[0],
						});
						operations.push({
							op: operation.op,
							sequence: checkpoint.sequence,
							identityCursor: checkpoint.identityCursor,
							outcome: reply.outcome.kind,
							checkpointHash: hashFn(checkpoint),
							eventsHash: hashFn(reply.events),
							outcomeHash: hashFn(reply.outcome),
						});
					}
					const final = primary.readCheckpointFn();
					trace.assertFinal?.(final);
					for (const host of bindings) {
						const restored = host.binding.createFn(
							host.binding.encodeFn({
								config: readCoreGameConfigFn(config),
								preferences,
								initial: {
									kind: "restore",
									checkpoint: final,
								},
							}),
						);
						try {
							assert.deepEqual(
								host.binding.decodeFn(restored.snapshot()),
								wireFn(final),
								trace.name + "/" + host.name + ": exact independent resume",
							);
							yield* inspectParityEngineFx(host, restored, final, unstarted);
							inspections[host.name]++;
						} finally {
							restored.free();
						}
					}
					return {
						name: trace.name,
						operations,
						sequence: final.sequence,
						finalHash: hashFn(final),
						restore: true,
						inspections,
						evidence: {
							input: constructorInput,
							steps: captures,
						},
					};
				}),
			),
		);
		if (Exit.isFailure(exit))
			failures.push({
				name: trace.name,
				detail: Cause.pretty(exit.cause),
			});
		else rows.push(exit.value);
	}
	return {
		traces: rows,
		failures,
	};
});
