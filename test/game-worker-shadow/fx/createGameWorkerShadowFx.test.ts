import { Cause, Effect } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { GameRuntimeLayerFx } from "~/game-runtime/layer/GameRuntimeLayerFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { GameWorkerShadowIntentFx } from "~/game-worker-shadow/context/GameWorkerShadowIntentFx";
import { createGameWorkerShadowFx } from "~/game-worker-shadow/fx/createGameWorkerShadowFx";
import type { RustRecordedAppliedSchema } from "~/game-worker-shadow/schema/RustRecordedAppliedSchema";
import type { RustShadowModule } from "~/game-worker-shadow/type/RustShadowModule";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";

const config = createJobTestConfig();
// These fake receipts exercise comparison and lifetime only. Native/WASM proofs own actual
// independent initialization; the synthetic RuntimeStore here starts with no live Items.
const initialReplyFn = (initial: CommittedTransitionSchema.Type) =>
	({
		sequence: initial.sequence,
		state: fromRuntimeFn({
			runtime: initial.runtime,
		}),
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
		outcome: {
			kind: "ok",
			result: {
				kind: "void",
			},
		},
	}) satisfies RustRecordedAppliedSchema.Type;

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
				const checkpoint = initialReplyFn(initial);
				const sessions: string[] = [];
				const bootstrapReceipts: string[] = [];
				const operations: string[] = [];
				const receipts: string[] = [];
				const reports: createGameWorkerShadowFx.Report[] = [];
				const module: RustShadowModule = {
					createSessionFn: (sessionJson, identitiesJson) => {
						creates += 1;
						sessions.push(sessionJson);
						bootstrapReceipts.push(identitiesJson);
						return {
							checkpoint_json: () => JSON.stringify(checkpoint),
							bootstrap_json: () =>
								JSON.stringify({
									...checkpoint,
									identityReplay: {
										status: "matched",
										provided: 1,
										consumed: 1,
									},
								}),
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
													result: {
														kind: "void",
													},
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
					preferences: {
						simpleMode: false,
						cheats: false,
					},
					module,
					config,
					initial: {
						kind: "new",
					},
					sessionId: mode,
					reportFn: (report) => {
						reports.push(report);
					},
				}).pipe(
					Effect.provideService(RuntimeIdentityFx, Effect.succeed("hydration:fixture")),
				);
				expect((yield* shadow.observation.beginFx(initial)).kind).toBe("inactive");
				expect(yield* shadow.bootstrapIdentityFx).toBe("hydration:fixture");
				shadow.initializeFn(initial);
				expect(sessions.map((session) => JSON.parse(session))).toEqual([
					{
						preferences: {
							simpleMode: false,
							cheats: false,
						},
						config,
						initial: {
							kind: "new",
						},
						seed: "serakki-worker-shadow",
						identityNamespace: mode,
					},
				]);
				expect(bootstrapReceipts.map((receipt) => JSON.parse(receipt))).toEqual([
					[
						"hydration:fixture",
					],
				]);
				const intent = {
					op: "game.acknowledgeEntry",
					payload: {},
				} as const;
				const first = yield* shadow.observation
					.beginFx(initial)
					.pipe(Effect.provideService(GameWorkerShadowIntentFx, intent));
				if (first.kind !== "active")
					throw new Error("Started shadow must admit its first observation");
				first.committedFn(initial, {
					result: undefined,
					transition: null,
				});
				expect(reports.at(-1)?.reason).toBe(mode);
				first.committedFn(initial, {
					result: undefined,
					transition: null,
				});
				first.failedFn(
					Cause.fail({
						_tag: "LaterFailure",
					}),
				);
				expect((yield* shadow.observation.beginFx(initial)).kind).toBe("inactive");
				shadow.initializeFn(initial);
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
				const checkpoint = initialReplyFn(initial);
				const reports: createGameWorkerShadowFx.Report[] = [];
				const module: RustShadowModule = {
					createSessionFn: () => {
						creates += 1;
						if (mode === "create") throw new Error("Fixture kernel creation failed");
						return {
							bootstrap_json: () =>
								JSON.stringify({
									...checkpoint,
									sequence: checkpoint.sequence + 1,
								}),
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
					preferences: {
						simpleMode: false,
						cheats: false,
					},
					module,
					config,
					initial: {
						kind: "new",
					},
					sessionId: mode,
					reportFn: (report) => {
						reports.push(report);
						throw new Error("Fixture reporting failed");
					},
				});
				expect(() => shadow.initializeFn(initial)).not.toThrow();
				shadow.initializeFn(initial);
				expect((yield* shadow.observation.beginFx(initial)).kind).toBe("inactive");
				expect(() => shadow.closeFn()).not.toThrow();
				expect(() => shadow.closeFn()).not.toThrow();
				shadow.initializeFn(initial);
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

	// Cancel's boolean receipt is absent from State. Matching world/tape/channel must never
	// certify Rust's invented successful cancellation when the exact TS core result was false.
	it.effect("stops when only the successful core result differs", () =>
		Effect.gen(function* () {
			const store = yield* RuntimeStoreFx;
			const initial = store.readUnsafeFn();
			const checkpoint = initialReplyFn(initial);
			let applies = 0;
			let frees = 0;
			const reports: createGameWorkerShadowFx.Report[] = [];
			const module: RustShadowModule = {
				createSessionFn: () => ({
					checkpoint_json: () => JSON.stringify(checkpoint),
					bootstrap_json: () => JSON.stringify(checkpoint),
					apply_json: () => {
						throw new Error("Replay requires an identity receipt");
					},
					apply_recorded_json: () => {
						applies += 1;
						return JSON.stringify({
							...checkpoint,
							outcome: {
								kind: "ok",
								result: {
									kind: "value",
									value: true,
								},
							},
						});
					},
					free: () => {
						frees += 1;
					},
				}),
			};
			const shadow = yield* createGameWorkerShadowFx({
				preferences: {
					simpleMode: false,
					cheats: false,
				},
				module,
				config,
				initial: {
					kind: "new",
				},
				sessionId: "result-mismatch",
				reportFn: (report) => {
					reports.push(report);
				},
			});
			shadow.initializeFn(initial);
			const attempt = yield* shadow.observation.beginFx(initial).pipe(
				Effect.provideService(GameWorkerShadowIntentFx, {
					op: "production.cancelJob",
					payload: {
						origin: {
							kind: "tool",
						},
						ownerItemId: "missing-owner",
						jobId: "missing-job",
					},
				}),
			);
			if (attempt.kind !== "active")
				throw new Error("Initialized shadow must observe the core result");
			attempt.committedFn(initial, {
				result: false,
				transition: null,
			});
			expect(reports.at(-1)).toMatchObject({
				kind: "stopped",
				reason: "mismatch",
				detail: "result",
				attempts: 0,
				throughSequence: 0,
			});
			expect((yield* shadow.observation.beginFx(initial)).kind).toBe("inactive");
			expect(applies).toBe(1);
			expect(store.readUnsafeFn()).toBe(initial);
			shadow.closeFn();
			expect(frees).toBe(1);
		}).pipe(
			Effect.provide(
				GameRuntimeLayerFx({
					config: prepareGameConfigFn(config),
				}),
			),
		),
	);

	// Output verification must expose numeric drift before schema admission erases it;
	// JSON string equality alone also erases the sign of zero.
	it.effect("retires bootstrap and replay when admission rewrites raw numbers", () =>
		Effect.gen(function* () {
			const store = yield* RuntimeStoreFx;
			const initial = store.readUnsafeFn();
			expect(initial.runtime.time).toBe(0);
			const checkpoint = initialReplyFn(initial);
			for (const stage of [
				"bootstrap",
				"replay",
			] as const) {
				for (const time of [
					"0.00001",
					"-0",
				]) {
					let applies = 0;
					let frees = 0;
					const reports: createGameWorkerShadowFx.Report[] = [];
					const bootstrap = JSON.stringify(checkpoint);
					const replay = JSON.stringify({
						...checkpoint,
						outcome: {
							kind: "ok",
							result: {
								kind: "value",
								value: false,
							},
						},
					});
					const rawBootstrap = bootstrap.replace('"time":0', `"time":${time}`);
					const rawReplay = replay.replace('"time":0', `"time":${time}`);
					expect(rawBootstrap).not.toBe(bootstrap);
					const module: RustShadowModule = {
						createSessionFn: () => ({
							checkpoint_json: () => bootstrap,
							bootstrap_json: () =>
								stage === "bootstrap" ? rawBootstrap : bootstrap,
							apply_json: () => {
								throw new Error("Replay requires an identity receipt");
							},
							apply_recorded_json: () => {
								applies += 1;
								return applies === 1 ? replay : rawReplay;
							},
							free: () => {
								frees += 1;
							},
						}),
					};
					const shadow = yield* createGameWorkerShadowFx({
						preferences: {
							simpleMode: false,
							cheats: false,
						},
						module,
						config: {
							...config,
							start: {
								...config.start,
								time: 0,
							},
						},
						initial: {
							kind: "new",
						},
						sessionId: `raw-${stage}-${time}`,
						reportFn: (report) => {
							reports.push(report);
						},
					});
					shadow.initializeFn(initial);
					const receipt = {
						result: false,
						transition: null,
					};
					if (stage === "replay") {
						expect(reports.map(({ kind }) => kind)).toEqual([
							"ready",
						]);
						const attempt = yield* shadow.observation.beginFx(initial).pipe(
							Effect.provideService(GameWorkerShadowIntentFx, {
								op: "production.cancelJob",
								payload: {
									origin: {
										kind: "tool",
									},
									ownerItemId: "missing-owner",
									jobId: "missing-job",
								},
							}),
						);
						if (attempt.kind !== "active")
							throw new Error("Exact bootstrap must start replay");
						attempt.committedFn(initial, receipt);
						expect(reports.at(-1)).toMatchObject({
							kind: "progress",
							attempts: 1,
						});
						attempt.committedFn(initial, receipt);
						attempt.committedFn(initial, receipt);
					}
					expect(reports.at(-1)).toMatchObject({
						kind: "stopped",
						reason: stage === "bootstrap" ? "bootstrap-failed" : "mismatch",
						attempts: stage === "bootstrap" ? 0 : 1,
						throughSequence: 0,
					});
					expect(reports.map(({ kind }) => kind)).toEqual(
						stage === "bootstrap"
							? [
									"stopped",
								]
							: [
									"ready",
									"progress",
									"stopped",
								],
					);
					expect((yield* shadow.observation.beginFx(initial)).kind).toBe("inactive");
					shadow.initializeFn(initial);
					expect(applies).toBe(stage === "bootstrap" ? 0 : 2);
					expect(store.readUnsafeFn()).toBe(initial);
					expect(receipt).toEqual({
						result: false,
						transition: null,
					});
					shadow.closeFn();
					shadow.closeFn();
					expect(frees).toBe(1);
				}
			}
		}).pipe(
			Effect.provide(
				GameRuntimeLayerFx({
					config: prepareGameConfigFn({
						...config,
						start: {
							...config.start,
							time: 0,
						},
					}),
				}),
			),
		),
	);
});
