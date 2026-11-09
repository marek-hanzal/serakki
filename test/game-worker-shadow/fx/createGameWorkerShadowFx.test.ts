import { Cause, Deferred, Effect } from "effect";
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
import type { RustShadowTransport } from "~/game-worker-shadow/type/RustShadowTransport";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";

const config = createJobTestConfig();
// Every fake response settles in Promise jobs before the next turn.
const settleReplayFx = Effect.promise(
	() => new Promise<void>((resolveFn) => setImmediate(resolveFn)),
);
// These fake receipts exercise comparison and lifetime only. Native parity proofs own actual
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
			itemHolds: {},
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
				const transport: RustShadowTransport = {
					initializeFn: async (sessionJson, identitiesJson) => {
						creates += 1;
						sessions.push(sessionJson);
						bootstrapReceipts.push(identitiesJson);
						return JSON.stringify({
							...checkpoint,
							identityReplay: {
								status: "matched",
								provided: 1,
								consumed: 1,
							},
						});
					},
					applyRecordedFn: async (operationJson, identitiesJson) => {
						operations.push(operationJson);
						receipts.push(identitiesJson);
						const source = JSON.stringify({
							...checkpoint,
							sequence:
								mode === "mismatch" ? checkpoint.sequence + 1 : checkpoint.sequence,
							events: [],
							runtimeIdentity: {
								revisions: {},
								itemHolds: {},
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
						return {
							source,
						};
					},
					closeFn: () => {
						frees += 1;
					},
				};
				const shadow = yield* createGameWorkerShadowFx({
					preferences: {
						simpleMode: false,
						cheats: false,
					},
					transport,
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
				yield* settleReplayFx;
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
				yield* settleReplayFx;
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

	it.effect("retires a stalled shadow when ordered replay fills without blocking TS", () =>
		Effect.gen(function* () {
			const store = yield* RuntimeStoreFx;
			const initial = store.readUnsafeFn();
			let opened = false;
			let replayed = false;
			let closed = 0;
			let rejectBootstrapFn: (cause: Error) => void = () => undefined;
			const reports: createGameWorkerShadowFx.Report[] = [];
			const shadow = yield* createGameWorkerShadowFx({
				preferences: {
					simpleMode: false,
					cheats: false,
				},
				transport: {
					initializeFn: () =>
						new Promise((_, rejectFn) => {
							opened = true;
							rejectBootstrapFn = rejectFn;
						}),
					applyRecordedFn: async () => {
						replayed = true;
						return {
							source: JSON.stringify(initialReplyFn(initial)),
						};
					},
					closeFn: () => {
						closed += 1;
						rejectBootstrapFn(new Error("Fixture transport closed"));
					},
				},
				config,
				initial: {
					kind: "new",
				},
				sessionId: "stalled",
				reportFn: (report) => {
					reports.push(report);
				},
			});
			shadow.initializeFn(initial);
			yield* settleReplayFx;
			expect(opened).toBe(true);
			for (let index = 0; index < 64; index += 1) {
				const attempt = yield* shadow.observation.beginFx(initial).pipe(
					Effect.provideService(GameWorkerShadowIntentFx, {
						op: "game.acknowledgeEntry",
						payload: {},
					}),
				);
				if (attempt.kind === "inactive") break;
				attempt.committedFn(initial, {
					result: undefined,
					transition: null,
				});
			}
			expect(reports).toMatchObject([
				{
					kind: "stopped",
					reason: "queue-full",
					attempts: 0,
				},
			]);
			expect((yield* shadow.observation.beginFx(initial)).kind).toBe("inactive");
			yield* settleReplayFx;
			shadow.closeFn();
			expect(closed).toBe(1);
			expect(replayed).toBe(false);
			expect(store.readUnsafeFn()).toBe(initial);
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
				const transport: RustShadowTransport = {
					initializeFn: async () => {
						creates += 1;
						if (mode === "create") throw new Error("Fixture kernel creation failed");
						return JSON.stringify({
							...checkpoint,
							sequence: checkpoint.sequence + 1,
						});
					},
					applyRecordedFn: async () => {
						applies += 1;
						throw new Error("Failed bootstrap cannot replay");
					},
					closeFn: () => {
						frees += 1;
						throw new Error("Fixture release failed");
					},
				};
				const shadow = yield* createGameWorkerShadowFx({
					preferences: {
						simpleMode: false,
						cheats: false,
					},
					transport,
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
				yield* settleReplayFx;
				expect((yield* shadow.observation.beginFx(initial)).kind).toBe("inactive");
				expect(() => shadow.closeFn()).not.toThrow();
				expect(() => shadow.closeFn()).not.toThrow();
				shadow.initializeFn(initial);
				expect((yield* shadow.observation.beginFx(initial)).kind).toBe("inactive");
				expect(creates).toBe(1);
				expect(applies).toBe(0);
				expect(frees).toBe(1);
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
			const transport: RustShadowTransport = {
				initializeFn: async () => JSON.stringify(checkpoint),
				applyRecordedFn: async (operation) => {
					applies += 1;
					expect(JSON.parse(operation)).toEqual({
						op: "production.cancelJob",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: "missing-owner",
							jobId: "missing-job",
						},
					});
					const source = JSON.stringify({
						...checkpoint,
						outcome: {
							kind: "ok",
							result: {
								kind: "value",
								value: true,
							},
						},
					});
					return {
						source,
					};
				},
				closeFn: () => {
					frees += 1;
				},
			};
			const shadow = yield* createGameWorkerShadowFx({
				preferences: {
					simpleMode: false,
					cheats: false,
				},
				transport,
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
							kind: "detail",
							watchId: 1,
						},
						ownerItemId: "missing-owner",
						ownerIdentity: {
							itemUid: "forge",
							location: {
								space: "home",
								position: {
									x: 0,
									y: 0,
								},
							},
						},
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
			yield* settleReplayFx;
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

	it.live("replays the domain start but excludes rejected player controls", () =>
		Effect.gen(function* () {
			const store = yield* RuntimeStoreFx;
			const initial = store.readUnsafeFn();
			const checkpoint = initialReplyFn(initial);
			const operations: unknown[] = [];
			const ready = yield* Deferred.make<createGameWorkerShadowFx.Report["kind"]>();
			const settled = yield* Deferred.make<createGameWorkerShadowFx.Report["kind"]>();
			const shadow = yield* createGameWorkerShadowFx({
				preferences: {
					simpleMode: false,
					cheats: false,
				},
				transport: {
					initializeFn: async () => JSON.stringify(checkpoint),
					applyRecordedFn: async (operationJson) => {
						operations.push(JSON.parse(operationJson));
						return {
							source: JSON.stringify({
								...checkpoint,
								outcome: {
									kind: "error",
									error: {
										code: "admission-rejected",
										message: "Incomplete materials",
										domainTag: "LineRunUnavailableError",
										domainData: {},
									},
								},
							}),
						};
					},
					closeFn: () => undefined,
				},
				config,
				initial: {
					kind: "new",
				},
				sessionId: "player-start",
				reportFn: ({ kind }) => {
					if (kind === "ready" || kind === "bootstrap-rejected" || kind === "stopped")
						Deferred.doneUnsafe(ready, Effect.succeed(kind));
					if (kind === "progress" || kind === "stopped")
						Deferred.doneUnsafe(settled, Effect.succeed(kind));
				},
			});
			yield* Effect.addFinalizer(() => Effect.sync(shadow.closeFn));
			shadow.initializeFn(initial);
			expect(yield* Deferred.await(ready).pipe(Effect.timeout("2 seconds"))).toBe("ready");
			const domainPayload = {
				origin: {
					kind: "detail",
					watchId: 1,
				},
				ownerItemId: "forge",
				productionUid: "line:forge:run",
			} as const;
			const attempt = yield* shadow.observation.beginFx(initial).pipe(
				Effect.provideService(GameWorkerShadowIntentFx, {
					op: "production.start",
					payload: {
						...domainPayload,
						ownerIdentity: {
							itemUid: "forge",
							location: {
								space: "home",
								position: {
									x: 0,
									y: 0,
								},
							},
						},
					},
				}),
			);
			if (attempt.kind !== "active") throw new Error("Missing shadow replay admission.");
			attempt.failedFn(
				Cause.fail({
					_tag: "BoardItemReferenceConflictError",
				}),
			);
			attempt.failedFn(
				Cause.fail({
					code: "control-unavailable",
				}),
			);
			attempt.failedFn(
				Cause.fail({
					_tag: "LineRunUnavailableError",
				}),
			);
			expect(yield* Deferred.await(settled).pipe(Effect.timeout("2 seconds"))).toBe(
				"progress",
			);
			expect(operations).toEqual([
				{
					op: "production.start",
					payload: {
						...domainPayload,
						origin: {
							kind: "tool",
						},
					},
				},
			]);
			expect((yield* shadow.observation.beginFx(initial)).kind).toBe("active");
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
					const transport: RustShadowTransport = {
						initializeFn: async () =>
							stage === "bootstrap" ? rawBootstrap : bootstrap,
						applyRecordedFn: async () => {
							applies += 1;
							return {
								source: applies === 1 ? replay : rawReplay,
							};
						},
						closeFn: () => {
							frees += 1;
						},
					};
					const shadow = yield* createGameWorkerShadowFx({
						preferences: {
							simpleMode: false,
							cheats: false,
						},
						transport,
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
					yield* settleReplayFx;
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
						yield* settleReplayFx;
						expect(reports.at(-1)).toMatchObject({
							kind: "progress",
							attempts: 1,
						});
						attempt.committedFn(initial, receipt);
						attempt.committedFn(initial, receipt);
					}
					yield* settleReplayFx;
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
