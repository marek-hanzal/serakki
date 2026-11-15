import { Cause, Deferred, Effect } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { GameRuntimeLayerFx } from "~/game-runtime/layer/GameRuntimeLayerFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { GameWorkerShadowIntentFx } from "~/game-worker-shadow/context/GameWorkerShadowIntentFx";
import { createGameWorkerShadowFx } from "~/game-worker-shadow/fx/createGameWorkerShadowFx";
import type { NativeCommandReplySchema } from "~/game-worker-shadow/schema/NativeCommandReplySchema";
import type { RustShadowTransport } from "~/game-worker-shadow/type/RustShadowTransport";

// Fake receipts protect comparison and lifetime; native parity owns independent initialization.
const config = prepareGameConfigFn(
	GameConfigSchema.parse({
		meta: {
			id: "shadow-lifetime",
			title: "Shadow lifetime",
			defaultSpaceSize: {
				width: 1,
				height: 1,
			},
		},
		groups: [],
		counters: [],
		materials: [],
		items: {},
		cursors: {},
		resources: {
			hero: 3,
		},
		atmospheres: [
			{
				uid: 1,
				title: "Empty",
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
			},
		],
		spaces: [
			{
				uid: 2,
				title: "Home",
				atmosphereUid: 1,
				width: 1,
				height: 1,
				mask: [],
				board: [],
			},
		],
		start: {
			time: 0,
			currentSpaceUid: 2,
			initialSpaceUids: [
				2,
			],
		},
	}),
);
const runtimeLayer = GameRuntimeLayerFx({
	config,
	random: [
		1,
		2,
		3,
		4,
	],
});
const preferences = {
	simpleMode: false,
	cheats: false,
};
const bytesFn = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
const appliedFn = (
	checkpoint: CheckpointSchema.Type,
	outcome: NativeCommandReplySchema.Type["outcome"],
): RustShadowTransport.Applied => ({
	reply: bytesFn({
		sequence: checkpoint.sequence,
		identityCursor: checkpoint.identityCursor,
		events: [],
		outcome,
	}),
	checkpoint: bytesFn(checkpoint),
});
// Every fake response settles in Promise jobs before the next turn.
const settleReplayFx = Effect.promise(
	() => new Promise<void>((resolveFn) => setImmediate(resolveFn)),
);

describe("Rust Worker shadow lifetime", () => {
	// A stopped shadow cannot manufacture continuous coverage by silently rebasing.
	it.effect("retires unsupported or mismatched replay without consuming later attempts", () =>
		Effect.gen(function* () {
			const store = yield* RuntimeStoreFx;
			const initial = store.readUnsafeFn();
			const checkpoint = yield* store.readCheckpoint;
			for (const mode of [
				"unsupported-operation",
				"mismatch",
			] as const) {
				let creates = 0,
					frees = 0;
				const sessions: unknown[] = [],
					operations: unknown[] = [];
				const reports: createGameWorkerShadowFx.Report[] = [];
				const transport: RustShadowTransport = {
					initializeFn: async (source) => {
						creates += 1;
						sessions.push(JSON.parse(new TextDecoder().decode(source)));
						return bytesFn(checkpoint);
					},
					commandFn: async (source) => {
						operations.push(JSON.parse(new TextDecoder().decode(source)));
						return appliedFn(
							mode === "mismatch"
								? {
										...checkpoint,
										sequence: checkpoint.sequence + 1,
									}
								: checkpoint,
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
										result: null,
									},
						);
					},
					closeFn: () => {
						frees += 1;
					},
				};
				const shadow = yield* createGameWorkerShadowFx({
					preferences,
					transport,
					config,
					initial: {
						kind: "new",
					},
					sessionId: mode,
					reportFn: (report) => {
						reports.push(report);
					},
				});
				expect(
					(yield* shadow.observation.beginFx(initial, checkpoint.identityCursor)).kind,
				).toBe("inactive");
				shadow.initializeFn(checkpoint);
				yield* settleReplayFx;
				expect(sessions).toEqual([
					expect.objectContaining({
						preferences,
						initial: {
							kind: "new",
							random: checkpoint.random,
						},
					}),
				]);
				const intent = {
					op: "game.acknowledgeEntry",
					payload: {},
				} as const;
				const first = yield* shadow.observation
					.beginFx(initial, checkpoint.identityCursor)
					.pipe(Effect.provideService(GameWorkerShadowIntentFx, intent));
				if (first.kind !== "active")
					throw new Error("Started shadow must admit its first observation");
				first.committedFn(
					initial,
					{
						result: undefined,
						transition: null,
					},
					checkpoint.identityCursor,
				);
				yield* settleReplayFx;
				expect(reports.at(-1)?.reason).toBe(mode);
				first.committedFn(
					initial,
					{
						result: undefined,
						transition: null,
					},
					checkpoint.identityCursor,
				);
				first.failedFn(
					Cause.fail({
						_tag: "LaterFailure",
					}),
					checkpoint.identityCursor,
				);
				expect(
					(yield* shadow.observation.beginFx(initial, checkpoint.identityCursor)).kind,
				).toBe("inactive");
				shadow.initializeFn(checkpoint);
				expect(creates).toBe(1);
				expect(operations).toEqual([
					intent,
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
		}).pipe(Effect.provide(runtimeLayer)),
	);

	it.effect("retires a stalled shadow when ordered replay fills without blocking TS", () =>
		Effect.gen(function* () {
			const store = yield* RuntimeStoreFx;
			const initial = store.readUnsafeFn();
			const checkpoint = yield* store.readCheckpoint;
			let opened = false,
				replayed = false,
				closed = 0;
			let rejectBootstrapFn: (cause: Error) => void = () => undefined;
			const reports: createGameWorkerShadowFx.Report[] = [];
			const shadow = yield* createGameWorkerShadowFx({
				preferences,
				config,
				initial: {
					kind: "new",
				},
				sessionId: "stalled",
				transport: {
					initializeFn: () =>
						new Promise((_, rejectFn) => {
							opened = true;
							rejectBootstrapFn = rejectFn;
						}),
					commandFn: async () => {
						replayed = true;
						return appliedFn(checkpoint, {
							kind: "ok",
							result: null,
						});
					},
					closeFn: () => {
						closed += 1;
						rejectBootstrapFn(new Error("Fixture transport closed"));
					},
				},
				reportFn: (report) => {
					reports.push(report);
				},
			});
			shadow.initializeFn(checkpoint);
			yield* settleReplayFx;
			expect(opened).toBe(true);
			for (let index = 0; index < 64; index += 1) {
				const attempt = yield* shadow.observation
					.beginFx(initial, checkpoint.identityCursor)
					.pipe(
						Effect.provideService(GameWorkerShadowIntentFx, {
							op: "game.acknowledgeEntry",
							payload: {},
						}),
					);
				if (attempt.kind === "inactive") break;
				attempt.committedFn(
					initial,
					{
						result: undefined,
						transition: null,
					},
					checkpoint.identityCursor,
				);
			}
			expect(reports).toMatchObject([
				{
					kind: "stopped",
					reason: "queue-full",
					attempts: 0,
				},
			]);
			expect(
				(yield* shadow.observation.beginFx(initial, checkpoint.identityCursor)).kind,
			).toBe("inactive");
			yield* settleReplayFx;
			shadow.closeFn();
			expect(closed).toBe(1);
			expect(replayed).toBe(false);
			expect(store.readUnsafeFn()).toBe(initial);
		}).pipe(Effect.provide(runtimeLayer)),
	);

	// Reporting/release defects cannot reject disposal or recreate a failed kernel.
	it.effect("closes failed bootstrap exactly once even when diagnostics and release throw", () =>
		Effect.gen(function* () {
			const store = yield* RuntimeStoreFx;
			const initial = store.readUnsafeFn();
			const checkpoint = yield* store.readCheckpoint;
			for (const mode of [
				"checkpoint",
				"create",
			] as const) {
				let creates = 0,
					frees = 0,
					applies = 0;
				const reports: createGameWorkerShadowFx.Report[] = [];
				const transport: RustShadowTransport = {
					initializeFn: async () => {
						creates += 1;
						if (mode === "create") throw new Error("Fixture kernel creation failed");
						return bytesFn({
							...checkpoint,
							sequence: checkpoint.sequence + 1,
						});
					},
					commandFn: async () => {
						applies += 1;
						throw new Error("Failed bootstrap cannot replay");
					},
					closeFn: () => {
						frees += 1;
						throw new Error("Fixture release failed");
					},
				};
				const shadow = yield* createGameWorkerShadowFx({
					preferences,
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
				expect(() => shadow.initializeFn(checkpoint)).not.toThrow();
				shadow.initializeFn(checkpoint);
				yield* settleReplayFx;
				expect(
					(yield* shadow.observation.beginFx(initial, checkpoint.identityCursor)).kind,
				).toBe("inactive");
				expect(() => shadow.closeFn()).not.toThrow();
				expect(() => shadow.closeFn()).not.toThrow();
				shadow.initializeFn(checkpoint);
				expect(
					(yield* shadow.observation.beginFx(initial, checkpoint.identityCursor)).kind,
				).toBe("inactive");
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
		}).pipe(Effect.provide(runtimeLayer)),
	);

	// A matching world cannot certify an invented successful cancellation.
	it.effect("stops when only the successful core result differs", () =>
		Effect.gen(function* () {
			const store = yield* RuntimeStoreFx;
			const initial = store.readUnsafeFn();
			const checkpoint = yield* store.readCheckpoint;
			let applies = 0,
				frees = 0;
			const reports: createGameWorkerShadowFx.Report[] = [];
			const transport: RustShadowTransport = {
				initializeFn: async () => bytesFn(checkpoint),
				commandFn: async (source) => {
					applies += 1;
					expect(JSON.parse(new TextDecoder().decode(source))).toEqual({
						op: "production.cancelJob",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: 4294967300,
							jobId: 4294967301,
						},
					});
					return appliedFn(checkpoint, {
						kind: "ok",
						result: true,
					});
				},
				closeFn: () => {
					frees += 1;
				},
			};
			const shadow = yield* createGameWorkerShadowFx({
				preferences,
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
			shadow.initializeFn(checkpoint);
			const attempt = yield* shadow.observation
				.beginFx(initial, checkpoint.identityCursor)
				.pipe(
					Effect.provideService(GameWorkerShadowIntentFx, {
						op: "production.cancelJob",
						payload: {
							origin: {
								kind: "detail",
								watchId: 1,
							},
							ownerItemId: 4294967300,
							ownerIdentity: {
								itemUid: 11,
								location: {
									space: 1,
									position: {
										x: 0,
										y: 0,
									},
								},
							},
							jobId: 4294967301,
						},
					}),
				);
			if (attempt.kind !== "active")
				throw new Error("Initialized shadow must observe the core result");
			attempt.committedFn(
				initial,
				{
					result: false,
					transition: null,
				},
				checkpoint.identityCursor,
			);
			yield* settleReplayFx;
			expect(reports.at(-1)).toMatchObject({
				kind: "stopped",
				reason: "mismatch",
				detail: "result",
				attempts: 0,
				throughSequence: 0,
			});
			expect(
				(yield* shadow.observation.beginFx(initial, checkpoint.identityCursor)).kind,
			).toBe("inactive");
			expect(applies).toBe(1);
			expect(store.readUnsafeFn()).toBe(initial);
			shadow.closeFn();
			expect(frees).toBe(1);
		}).pipe(Effect.provide(runtimeLayer)),
	);

	it.live("replays the domain start but excludes rejected player controls", () =>
		Effect.gen(function* () {
			const store = yield* RuntimeStoreFx;
			const initial = store.readUnsafeFn();
			const checkpoint = yield* store.readCheckpoint;
			const operations: unknown[] = [];
			const ready = yield* Deferred.make<createGameWorkerShadowFx.Report["kind"]>();
			const settled = yield* Deferred.make<createGameWorkerShadowFx.Report["kind"]>();
			const shadow = yield* createGameWorkerShadowFx({
				preferences,
				config,
				initial: {
					kind: "new",
				},
				sessionId: "player-start",
				transport: {
					initializeFn: async () => bytesFn(checkpoint),
					commandFn: async (source) => {
						operations.push(JSON.parse(new TextDecoder().decode(source)));
						return appliedFn(checkpoint, {
							kind: "error",
							error: {
								code: "admission-rejected",
								message: "Incomplete materials",
								domainTag: "LineRunUnavailableError",
								domainData: {},
							},
						});
					},
					closeFn: () => undefined,
				},
				reportFn: ({ kind }) => {
					if (kind === "ready" || kind === "stopped")
						Deferred.doneUnsafe(ready, Effect.succeed(kind));
					if (kind === "progress" || kind === "stopped")
						Deferred.doneUnsafe(settled, Effect.succeed(kind));
				},
			});
			yield* Effect.addFinalizer(() => Effect.sync(shadow.closeFn));
			shadow.initializeFn(checkpoint);
			expect(yield* Deferred.await(ready).pipe(Effect.timeout("2 seconds"))).toBe("ready");
			const domainPayload = {
				origin: {
					kind: "detail",
					watchId: 1,
				},
				ownerItemId: 4294967300,
				productionUid: 12,
			} as const;
			const attempt = yield* shadow.observation
				.beginFx(initial, checkpoint.identityCursor)
				.pipe(
					Effect.provideService(GameWorkerShadowIntentFx, {
						op: "production.start",
						payload: {
							...domainPayload,
							ownerIdentity: {
								itemUid: 11,
								location: {
									space: 1,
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
				checkpoint.identityCursor,
			);
			attempt.failedFn(
				Cause.fail({
					code: "control-unavailable",
				}),
				checkpoint.identityCursor,
			);
			attempt.failedFn(
				Cause.fail({
					_tag: "LineRunUnavailableError",
				}),
				checkpoint.identityCursor,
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
			expect(
				(yield* shadow.observation.beginFx(initial, checkpoint.identityCursor)).kind,
			).toBe("active");
		}).pipe(Effect.provide(runtimeLayer)),
	);

	// Admission must expose numeric drift; serializing again alone also erases negative zero.
	it.effect("retires bootstrap and replay when admission rewrites raw numbers", () =>
		Effect.gen(function* () {
			const store = yield* RuntimeStoreFx;
			const initial = store.readUnsafeFn();
			const checkpoint = yield* store.readCheckpoint;
			expect(initial.runtime.time).toBe(0);
			for (const stage of [
				"bootstrap",
				"replay",
			] as const)
				for (const time of [
					"0.00001",
					"-0",
				]) {
					let applies = 0,
						frees = 0;
					const reports: createGameWorkerShadowFx.Report[] = [];
					const bootstrap = JSON.stringify(checkpoint);
					const raw = new TextEncoder().encode(
						bootstrap.replace('"time":0', '"time":' + time),
					);
					expect(new TextDecoder().decode(raw)).not.toBe(bootstrap);
					const transport: RustShadowTransport = {
						initializeFn: async () =>
							stage === "bootstrap" ? raw : bytesFn(checkpoint),
						commandFn: async () => {
							applies += 1;
							return {
								...appliedFn(checkpoint, {
									kind: "ok",
									result: false,
								}),
								checkpoint: applies === 1 ? bytesFn(checkpoint) : raw,
							};
						},
						closeFn: () => {
							frees += 1;
						},
					};
					const shadow = yield* createGameWorkerShadowFx({
						preferences,
						transport,
						config,
						initial: {
							kind: "new",
						},
						sessionId: "raw-" + stage + "-" + time,
						reportFn: (report) => {
							reports.push(report);
						},
					});
					shadow.initializeFn(checkpoint);
					yield* settleReplayFx;
					const receipt = {
						result: false,
						transition: null,
					};
					if (stage === "replay") {
						expect(reports.map(({ kind }) => kind)).toEqual([
							"ready",
						]);
						const attempt = yield* shadow.observation
							.beginFx(initial, checkpoint.identityCursor)
							.pipe(
								Effect.provideService(GameWorkerShadowIntentFx, {
									op: "production.cancelJob",
									payload: {
										origin: {
											kind: "tool",
										},
										ownerItemId: 4294967300,
										jobId: 4294967301,
									},
								}),
							);
						if (attempt.kind !== "active")
							throw new Error("Exact bootstrap must start replay");
						attempt.committedFn(initial, receipt, checkpoint.identityCursor);
						yield* settleReplayFx;
						expect(reports.at(-1)).toMatchObject({
							kind: "progress",
							attempts: 1,
						});
						attempt.committedFn(initial, receipt, checkpoint.identityCursor);
						attempt.committedFn(initial, receipt, checkpoint.identityCursor);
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
					expect(
						(yield* shadow.observation.beginFx(initial, checkpoint.identityCursor))
							.kind,
					).toBe("inactive");
					shadow.initializeFn(checkpoint);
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
		}).pipe(Effect.provide(runtimeLayer)),
	);
});
