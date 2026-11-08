import { Cause, Effect } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { z } from "zod";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameRuntimeLayerFx } from "~/game-runtime/layer/GameRuntimeLayerFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { GameWorkerShadowIntentFx } from "~/game-worker-shadow/context/GameWorkerShadowIntentFx";
import { createGameWorkerShadowFx } from "~/game-worker-shadow/fx/createGameWorkerShadowFx";
import { RustAppliedSchema } from "~/game-worker-shadow/schema/RustAppliedSchema";
import type { RustShadowModule } from "~/game-worker-shadow/type/RustShadowModule";

const config = createJobTestConfig();
const BootstrapSchema = z.looseObject({
	checkpoint: RustAppliedSchema.pick({
		sequence: true,
		state: true,
	}),
});

describe("Rust Worker shadow lifetime", () => {
	// A stopped shadow must never manufacture continuous coverage by silently rebasing.
	it.effect("retires unsupported or mismatched replay without consuming later attempts", () =>
		Effect.gen(function* () {
			const store = yield* RuntimeStoreFx;
			const initial = store.readUnsafeFn();
			for (const mode of [
				"unsupported-operation",
				"mismatch",
			] as const) {
				let creates = 0;
				let frees = 0;
				const operations: string[] = [];
				const receipts: string[] = [];
				const reports: createGameWorkerShadowFx.Report[] = [];
				const module: RustShadowModule = {
					createFn: (bootstrapJson) => {
						creates += 1;
						const { checkpoint } = BootstrapSchema.parse(JSON.parse(bootstrapJson));
						return {
							checkpoint_json: () => JSON.stringify(checkpoint),
							apply_json: () => {
								throw new Error("Worker replay requires identity receipts");
							},
							apply_recorded_json: (operationJson, identitiesJson) => {
								operations.push(operationJson);
								receipts.push(identitiesJson);
								return JSON.stringify({
									...checkpoint,
									sequence:
										mode === "mismatch"
											? checkpoint.sequence + 1
											: checkpoint.sequence,
									events: [],
									runtimeIdentity: {
										revisions: {},
										movementHolds: {},
									},
									identityReplay: {
										status: "matched",
										provided: 0,
										consumed: 0,
									},
									outcome:
										mode === "unsupported-operation"
											? {
													kind: "error",
													error: {
														code: mode,
														message: "Unsupported fixture operation",
													},
												}
											: {
													kind: "ok",
													result: {},
												},
								});
							},
							free: () => {
								frees += 1;
							},
						};
					},
				};
				const shadow = yield* createGameWorkerShadowFx({
					module,
					config,
					sessionId: mode,
					reportFn: (report) => {
						reports.push(report);
					},
				});
				expect((yield* shadow.observation.beginFx(initial)).kind).toBe("inactive");
				shadow.startFn(initial);
				const intent = {
					op: "game.setSimpleMode",
					payload: {
						enabled: false,
					},
				} as const;
				const first = yield* shadow.observation
					.beginFx(initial)
					.pipe(Effect.provideService(GameWorkerShadowIntentFx, intent));
				if (first.kind !== "active")
					throw new Error("Started shadow must admit its first observation");
				first.committedFn(initial);
				expect(reports.at(-1)?.reason).toBe(mode);
				first.committedFn(initial);
				first.failedFn(
					Cause.fail({
						_tag: "LaterFailure",
					}),
				);
				expect((yield* shadow.observation.beginFx(initial)).kind).toBe("inactive");
				shadow.startFn(initial);
				expect(creates).toBe(1);
				expect(operations.map((operation) => JSON.parse(operation))).toEqual([
					intent,
				]);
				expect(receipts.map((receipt) => JSON.parse(receipt))).toEqual([
					[],
				]);
				shadow.closeFn();
				shadow.closeFn();
				expect(frees).toBe(1);
				expect(reports.map((report) => report.kind)).toEqual([
					"ready",
					"stopped",
					"closed",
				]);
				expect(store.readUnsafeFn()).toBe(initial);
			}
		}).pipe(
			Effect.provide(
				GameRuntimeLayerFx({
					config: prepareGameConfigFn(config),
				}),
			),
		),
	);

	// An allocation can fail before or after a kernel exists; optional comparison must never
	// leak/recreate that lifetime or let reporting/free defects reject primary Worker disposal.
	it.effect("closes failed bootstrap exactly once even when diagnostics and release throw", () =>
		Effect.gen(function* () {
			const store = yield* RuntimeStoreFx;
			const initial = store.readUnsafeFn();
			for (const mode of [
				"checkpoint",
				"create",
			] as const) {
				let creates = 0;
				let frees = 0;
				let applies = 0;
				const reports: createGameWorkerShadowFx.Report[] = [];
				const module: RustShadowModule = {
					createFn: (bootstrapJson) => {
						creates += 1;
						if (mode === "create") throw new Error("Fixture kernel creation failed");
						const { checkpoint } = BootstrapSchema.parse(JSON.parse(bootstrapJson));
						return {
							checkpoint_json: () =>
								JSON.stringify({
									...checkpoint,
									sequence: checkpoint.sequence + 1,
								}),
							apply_json: () => {
								applies += 1;
								throw new Error("Failed bootstrap cannot replay");
							},
							apply_recorded_json: () => {
								applies += 1;
								throw new Error("Failed bootstrap cannot replay");
							},
							free: () => {
								frees += 1;
								throw new Error("Fixture release failed");
							},
						};
					},
				};
				const shadow = yield* createGameWorkerShadowFx({
					module,
					config,
					sessionId: mode,
					reportFn: (report) => {
						reports.push(report);
						throw new Error("Fixture reporting failed");
					},
				});
				expect(() => shadow.startFn(initial)).not.toThrow();
				shadow.startFn(initial);
				expect((yield* shadow.observation.beginFx(initial)).kind).toBe("inactive");
				expect(() => shadow.closeFn()).not.toThrow();
				expect(() => shadow.closeFn()).not.toThrow();
				shadow.startFn(initial);
				expect((yield* shadow.observation.beginFx(initial)).kind).toBe("inactive");
				expect(creates).toBe(1);
				expect(applies).toBe(0);
				expect(frees).toBe(mode === "checkpoint" ? 1 : 0);
				expect(reports).toMatchObject([
					{
						kind: "stopped",
						reason: "bootstrap-failed",
					},
					{
						kind: "closed",
					},
				]);
				expect(store.readUnsafeFn()).toBe(initial);
			}
		}).pipe(
			Effect.provide(
				GameRuntimeLayerFx({
					config: prepareGameConfigFn(config),
				}),
			),
		),
	);
});
