import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { TickClockFx } from "~/game-tick/context/TickClockFx";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { createHttpProjectResourceUrlsFx } from "~/project-resource/fx/createHttpProjectResourceUrlsFx";
import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Clock, Deferred, Effect, Exit, Fiber, SubscriptionRef } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { afterEach, vi } from "vitest";
import { TestClock } from "effect/testing";

import type { EditorBoardGame } from "~/editor-board/type/EditorBoardGame";
import type { GameSession } from "~/game-session/type/GameSession";
import { createEditorBoardGameFx } from "~/editor-board/fx/createEditorBoardGameFx";
import { createEditorBoardGameResourceFx } from "~/editor-board/fx/createEditorBoardGameResourceFx";
import type { GameEngineResource } from "~/playable-game/type/GameEngineResource";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { setSpeedUpGameplayFx } from "~/game-cheat/fx/setSpeedUpGameplayFx";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import {
	editorTestResources,
	editorTestPayload,
} from "~test/project-authoring/support/editorTestPayload";

const createProject = (revision: number): ProjectPayloadSchema.Type => ({
	projectId: "editor-board",
	title: editorTestPayload.config.meta.title,
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: revision + 1,
	revision,
	config: prepareGameConfigFn(editorTestPayload.config),
	resources: editorTestResources,
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe("Board Scenario createEditorBoardGameResourceFx", () => {
	it("pins selected host services across deferred Board creation, reset and release", async () => {
		const decoyClock = Effect.runSync(Clock.Clock);
		const clock: Clock.Clock = {
			currentTimeMillis: decoyClock.currentTimeMillis,
			currentTimeMillisUnsafe: () => decoyClock.currentTimeMillisUnsafe(),
			currentTimeNanos: decoyClock.currentTimeNanos,
			currentTimeNanosUnsafe: () => decoyClock.currentTimeNanosUnsafe(),
			monotonicTimeNanos: decoyClock.monotonicTimeNanos,
			monotonicTimeNanosUnsafe: () => decoyClock.monotonicTimeNanosUnsafe(),
			sleep: (duration) => decoyClock.sleep(duration),
		};
		let sequence = 0;
		const identityFx = Effect.sync(() => `board-host:${++sequence}`);
		const tickClockFx = Effect.succeed(0);
		const records: DiagnosticRecordSchema.Type[] = [];
		const diagnostics: ApplicationDiagnostics = {
			writeApplicationLogFx: () => Effect.die("Unused application log"),
			writeDiagnosticRecordFx: (record) =>
				Effect.sync(() => {
					records.push(record);
				}),
		};
		const identities: ProjectResourceUrls.Identity[] = [];
		const urls: ProjectResourceUrls = {
			openSessionFx: Effect.succeed({
				readUrlFn: (identity) => {
					identities.push(identity);
					return "test:selected-host";
				},
			}),
		};

		const owner = await Effect.runPromise(
			createEditorBoardGameResourceFx().pipe(
				Effect.provideService(ProjectResourceUrls, urls),
				Effect.provideService(ApplicationDiagnostics, diagnostics),
				Effect.provideService(Clock.Clock, clock),
				Effect.provideService(RuntimeIdentityFx, identityFx),
				Effect.provideService(TickClockFx, tickClockFx),
			),
		);
		const decoy: ApplicationDiagnostics = {
			...diagnostics,
			writeDiagnosticRecordFx: () => Effect.die("Wrong diagnostics owner"),
		};
		const runFn = <Value, Error>(effect: Effect.Effect<Value, Error>) =>
			Effect.runPromise(
				effect.pipe(
					Effect.provideService(ApplicationDiagnostics, decoy),
					Effect.provideService(ProjectResourceUrls, {
						openSessionFx: Effect.die("Wrong URL host"),
					}),
					Effect.provideService(Clock.Clock, decoyClock),
					Effect.provideService(RuntimeIdentityFx, Effect.die("Wrong identity host")),
					Effect.provideService(TickClockFx, Effect.die("Wrong Tick clock host")),
				),
			);
		const assertSelectedServicesFn = (game: GameSession) => {
			const selectedTickClock = game.readFn(TickClockFx);
			if (Exit.isFailure(selectedTickClock)) throw new Error("Board Tick clock is missing");
			expect(selectedTickClock.value).toBe(tickClockFx);
			const selectedClock = game.readFn(Clock.Clock);
			if (Exit.isFailure(selectedClock)) throw new Error("Board Clock is missing");
			expect(selectedClock.value).toBe(clock);
			const selectedIdentity = game.readFn(RuntimeIdentityFx);
			if (Exit.isFailure(selectedIdentity)) throw new Error("Board identity is missing");
			expect(selectedIdentity.value).toBe(identityFx);
			expect(game.getSnapshotFn().items[0]?.revision).toMatch(/^revision:board-host:/);
		};
		const project = createProject(1);
		await runFn(owner.syncFx(project));
		const state = await Effect.runPromise(SubscriptionRef.get(owner.state));
		expect(state.type).toBe("ready");
		if (state.type !== "ready") throw new Error("Board is missing");
		assertSelectedServicesFn(state.resource.game);
		expect(identities).toEqual([]);
		expect(state.resource.game.getResourceUrlFn("item-water")).toBe("test:selected-host");
		expect(identities).toEqual([
			{
				projectId: "editor-board",
				resourceUid: "item-water",
				version: "1",
			},
		]);
		await runFn(owner.resetFx(project, state.resource.game));
		const reset = await Effect.runPromise(SubscriptionRef.get(owner.state));
		if (reset.type !== "ready") throw new Error("Reset Board is missing");
		expect(reset.resource.game).not.toBe(state.resource.game);
		assertSelectedServicesFn(reset.resource.game);
		expect(reset.resource.game.getResourceUrlFn("item-water")).toBe("test:selected-host");
		await runFn(owner.shutdownFx);
		expect(records.filter((record) => record.event === "session-started")).toHaveLength(2);
		expect(records.filter((record) => record.event === "session-ended")).toHaveLength(2);
	});

	it("waits for the newly rendered Board scene before capturing after reset", async () => {
		const owner = await Effect.runPromise(
			createEditorBoardGameResourceFx().pipe(
				Effect.provideService(
					ProjectResourceUrls,
					Effect.runSync(
						createHttpProjectResourceUrlsFx({
							baseUrl: "http://localhost/api",
						}),
					),
				),
				Effect.provideService(
					ApplicationDiagnostics,
					Effect.runSync(
						createTestApplicationDiagnosticsFx(() =>
							typeof window === "undefined"
								? undefined
								: readTestRendererApiFn()?.diagnostics,
						),
					),
				),
			),
		);
		const project = createProject(1);
		await Effect.runPromise(owner.syncFx(project));
		const first = await Effect.runPromise(SubscriptionRef.get(owner.state));
		if (first.type !== "ready") throw new Error("Board is missing.");
		let oldCaptureCount = 0;
		const unregisterOldFn = owner.registerSceneCaptureFn(
			first.resource.game,
			Effect.sync(() => {
				oldCaptureCount++;
				return "data:image/png;base64,old";
			}),
		);
		const batch = Effect.runPromise(
			owner.runCommandsFx(project, [
				{
					id: "reset-before-capture",
					type: "reset",
				},
				{
					id: "new-image",
					type: "screenshot",
				},
			]),
		);
		let refreshedGame: GameSession | undefined;
		await vi.waitFor(async () => {
			const state = await Effect.runPromise(SubscriptionRef.get(owner.state));
			expect(state.type).toBe("ready");
			if (state.type !== "ready") return;
			expect(state.resource.game).not.toBe(first.resource.game);
			refreshedGame = state.resource.game;
		});
		if (refreshedGame === undefined) throw new Error("Reset Board is missing.");
		const unregisterNewFn = owner.registerSceneCaptureFn(
			refreshedGame,
			Effect.succeed("data:image/png;base64,new"),
		);
		const result = await batch;
		expect(result.screenshots).toEqual([
			{
				id: "new-image",
				dataUrl: "data:image/png;base64,new",
			},
		]);
		expect(oldCaptureCount).toBe(0);
		unregisterNewFn();
		unregisterOldFn();
		await Effect.runPromise(owner.releaseCurrentFx);
	});

	it.effect(
		"fails and retires an unsettled screenshot at its deadline, skipping the later Board command",
		() =>
			Effect.gen(function* () {
				const owner = yield* createEditorBoardGameResourceFx().pipe(
					Effect.provideService(
						ProjectResourceUrls,
						Effect.runSync(
							createHttpProjectResourceUrlsFx({
								baseUrl: "http://localhost/api",
							}),
						),
					),
					Effect.provideService(
						ApplicationDiagnostics,
						Effect.runSync(createTestApplicationDiagnosticsFx(() => undefined)),
					),
				);
				const project = createProject(1);
				yield* owner.syncFx(project);
				const state = yield* SubscriptionRef.get(owner.state);
				if (state.type !== "ready") throw new Error("Board is missing.");
				const entered = yield* Deferred.make<void>();
				let cancelled = false;
				const unregisterFn = owner.registerSceneCaptureFn(
					state.resource.game,
					Deferred.succeed(entered, undefined).pipe(
						Effect.andThen(Effect.never),
						Effect.ensuring(
							Effect.sync(() => {
								cancelled = true;
							}),
						),
					),
				);
				const batch = yield* Effect.forkChild(
					owner.runCommandsFx(project, [
						{
							id: "unsettled-image",
							type: "screenshot",
						},
						{
							id: "later-board",
							type: "board",
							data: {},
						},
					]),
				);
				yield* Deferred.await(entered);
				yield* TestClock.adjust(14999);
				expect(batch.pollUnsafe()).toBeUndefined();
				yield* TestClock.adjust(1);
				const result = yield* Fiber.join(batch);
				expect(result.status).toBe("failed");
				expect(result.steps).toMatchObject([
					{
						id: "unsettled-image",
						status: "failed",
						error: expect.stringContaining(
							"The Board screenshot did not finish rendering.",
						),
					},
					{
						id: "later-board",
						status: "skipped",
					},
				]);
				expect(result.screenshots).toEqual([]);
				expect(cancelled).toBe(true);
				unregisterFn();
				yield* owner.releaseCurrentFx;
			}),
	);

	it.effect(
		"captures ordered Board screenshots from the scene registered for the live session",
		() =>
			Effect.gen(function* () {
				const owner = yield* createEditorBoardGameResourceFx().pipe(
					Effect.provideService(
						ProjectResourceUrls,
						Effect.runSync(
							createHttpProjectResourceUrlsFx({
								baseUrl: "http://localhost/api",
							}),
						),
					),
					Effect.provideService(
						ApplicationDiagnostics,
						Effect.runSync(
							createTestApplicationDiagnosticsFx(() =>
								typeof window === "undefined"
									? undefined
									: readTestRendererApiFn()?.diagnostics,
							),
						),
					),
				);
				const project = createProject(1);
				yield* owner.syncFx(project);
				const state = yield* SubscriptionRef.get(owner.state);
				if (state.type !== "ready") throw new Error("Board is missing.");
				const captures: string[] = [];
				const unregisterFn = owner.registerSceneCaptureFn(
					state.resource.game,
					Effect.sync(() => {
						const dataUrl = `data:image/png;base64,${captures.length === 0 ? "first" : "second"}`;
						captures.push(dataUrl);
						return dataUrl;
					}),
				);
				const result = yield* owner.runCommandsFx(project, [
					{
						id: "initial-image",
						type: "screenshot",
					},
					{
						id: "current-board",
						type: "board",
						data: {},
					},
					{
						id: "later-image",
						type: "screenshot",
					},
				]);
				expect(result.text).toContain(
					'## 1. screenshot\n\nID: "initial-image"\n\nStatus: success',
				);
				expect(result.text).toContain(
					'## 3. screenshot\n\nID: "later-image"\n\nStatus: success',
				);
				expect(result.screenshots).toEqual([
					{
						id: "initial-image",
						dataUrl: "data:image/png;base64,first",
					},
					{
						id: "later-image",
						dataUrl: "data:image/png;base64,second",
					},
				]);
				expect(captures).toHaveLength(2);
				unregisterFn();
				yield* owner.releaseCurrentFx;
			}),
	);

	it.effect(
		"runs named snapshots and explicit-space template application in manual mode across a project refresh",
		() =>
			Effect.gen(function* () {
				const owner = yield* createEditorBoardGameResourceFx().pipe(
					Effect.provideService(
						ProjectResourceUrls,
						Effect.runSync(
							createHttpProjectResourceUrlsFx({
								baseUrl: "http://localhost/api",
							}),
						),
					),
					Effect.provideService(
						ApplicationDiagnostics,
						Effect.runSync(
							createTestApplicationDiagnosticsFx(() =>
								typeof window === "undefined"
									? undefined
									: readTestRendererApiFn()?.diagnostics,
							),
						),
					),
				);
				const project = createProject(1);
				yield* owner.syncFx(project);
				const result = yield* owner.runCommandsFx(project, [
					{
						id: "mode-1",
						type: "mode",
						data: {
							mode: "manual",
						},
					},
					{
						id: "apply_template-2",
						type: "apply_template",
						data: {
							templateUid: "initial",
							space: 1,
						},
					},
					{
						id: "other-space",
						type: "board",
						data: {
							space: 1,
						},
					},
					{
						id: "tick-4",
						type: "tick",
						data: {
							elapsedMs: 100,
						},
					},
					{
						id: "after-tick",
						type: "runtime",
					},
				]);
				expect(result.text).toContain(
					'## 3. board\n\nID: "other-space"\n\nStatus: success',
				);
				expect(result.text).toContain("Space: 1");
				expect(result.text).toContain("Water [item template:water; live instance:");
				expect(result.text).toContain(
					'## 5. runtime\n\nID: "after-tick"\n\nStatus: success',
				);
				expect(yield* SubscriptionRef.get(owner.manualMode)).toBe(true);
				yield* owner.publishFx(createProject(2));
				expect(yield* SubscriptionRef.get(owner.manualMode)).toBe(true);
				const refreshed = yield* SubscriptionRef.get(owner.state);
				if (refreshed.type !== "ready") throw new Error("Refreshed Board is missing.");
				expect(refreshed.resource.game.projectRevision).toBe(2);
				expect(
					refreshed.resource.game
						.getSnapshotFn()
						.items.every(
							({ location }) => location.scope !== "board" || location.space !== 1,
						),
				).toBe(true);
				yield* owner.releaseCurrentFx;
			}),
	);

	it.effect("stops a batch at its first failed step without undoing its earlier template", () =>
		Effect.gen(function* () {
			const owner = yield* createEditorBoardGameResourceFx().pipe(
				Effect.provideService(
					ProjectResourceUrls,
					Effect.runSync(
						createHttpProjectResourceUrlsFx({
							baseUrl: "http://localhost/api",
						}),
					),
				),
				Effect.provideService(
					ApplicationDiagnostics,
					Effect.runSync(
						createTestApplicationDiagnosticsFx(() =>
							typeof window === "undefined"
								? undefined
								: readTestRendererApiFn()?.diagnostics,
						),
					),
				),
			);
			const project = createProject(1);
			yield* owner.syncFx(project);
			const result = yield* owner.runCommandsFx(project, [
				{
					id: "mode-6",
					type: "mode",
					data: {
						mode: "manual",
					},
				},
				{
					id: "apply_template-7",
					type: "apply_template",
					data: {
						templateUid: "initial",
						space: 1,
					},
				},
				{
					id: "apply_template-8",
					type: "apply_template",
					data: {
						templateUid: "missing",
						space: 1,
					},
				},
				{
					id: "must-not-run",
					type: "board",
					data: {},
				},
			]);
			expect(result.status).toBe("failed");
			expect(result.steps).toEqual([
				{
					id: "mode-6",
					type: "mode",
					status: "success",
					result: {
						mode: "manual",
					},
				},
				{
					id: "apply_template-7",
					type: "apply_template",
					status: "success",
					result: {
						templateUid: "initial",
						space: 1,
					},
				},
				{
					id: "apply_template-8",
					type: "apply_template",
					status: "failed",
					error: "TemplateNotFoundError",
				},
				{
					id: "must-not-run",
					type: "board",
					status: "skipped",
					error: 'Skipped after command "apply_template-8" failed.',
				},
			]);
			expect(result.text).toContain(
				'## 3. apply_template\n\nID: "apply_template-8"\n\nStatus: failed',
			);
			expect(result.text).toContain('## 4. board\n\nID: "must-not-run"\n\nStatus: skipped');
			const state = yield* SubscriptionRef.get(owner.state);
			if (state.type !== "ready") throw new Error("Board is missing.");
			expect(state.resource.game.getSnapshotFn().templateUidBySpace[1]).toBe("initial");
			yield* owner.releaseCurrentFx;
		}),
	);
	it.effect("resets inside a batch and continues against the fresh Board in manual mode", () =>
		Effect.gen(function* () {
			const owner = yield* createEditorBoardGameResourceFx().pipe(
				Effect.provideService(
					ProjectResourceUrls,
					Effect.runSync(
						createHttpProjectResourceUrlsFx({
							baseUrl: "http://localhost/api",
						}),
					),
				),
				Effect.provideService(
					ApplicationDiagnostics,
					Effect.runSync(
						createTestApplicationDiagnosticsFx(() =>
							typeof window === "undefined"
								? undefined
								: readTestRendererApiFn()?.diagnostics,
						),
					),
				),
			);
			const project = createProject(1);
			yield* owner.syncFx(project);
			const before = yield* SubscriptionRef.get(owner.state);
			if (before.type !== "ready") throw new Error("Initial Board is missing.");
			const result = yield* owner.runCommandsFx(project, [
				{
					id: "mode-10",
					type: "mode",
					data: {
						mode: "manual",
					},
				},
				{
					id: "apply_template-11",
					type: "apply_template",
					data: {
						templateUid: "initial",
						space: 1,
					},
				},
				{
					id: "reset-12",
					type: "reset",
				},
				{
					id: "after-reset",
					type: "board",
					data: {
						space: 1,
					},
				},
				{
					id: "tick-14",
					type: "tick",
					data: {
						elapsedMs: 100,
					},
				},
			]);
			expect(result.text).toContain('## 3. reset\n\nID: "reset-12"\n\nStatus: success');
			expect(result.text).toContain("Board reset to its authored start state.");
			expect(result.text).toContain('## 4. board\n\nID: "after-reset"\n\nStatus: success');
			expect(result.text).toContain(
				"Space 1 does not exist in the project or this Board runtime.",
			);
			expect(result.text).toContain('## 5. tick\n\nID: "tick-14"\n\nStatus: success');
			const after = yield* SubscriptionRef.get(owner.state);
			if (after.type !== "ready") throw new Error("Reset Board is missing.");
			expect(after.resource.game).not.toBe(before.resource.game);
			expect(after.resource.game.getSnapshotFn().templateUidBySpace[1]).toBeUndefined();
			expect(yield* SubscriptionRef.get(owner.manualMode)).toBe(true);
			yield* owner.releaseCurrentFx;
		}),
	);
	it.effect("reset restores authored start and ignores requests from the discarded game", () =>
		Effect.gen(function* () {
			const owner = yield* createEditorBoardGameResourceFx().pipe(
				Effect.provideService(
					ProjectResourceUrls,
					Effect.runSync(
						createHttpProjectResourceUrlsFx({
							baseUrl: "http://localhost/api",
						}),
					),
				),
				Effect.provideService(
					ApplicationDiagnostics,
					Effect.runSync(
						createTestApplicationDiagnosticsFx(() =>
							typeof window === "undefined"
								? undefined
								: readTestRendererApiFn()?.diagnostics,
						),
					),
				),
			);
			const project = createProject(1);
			yield* owner.syncFx(project);
			const before = yield* SubscriptionRef.get(owner.state);
			if (before.type !== "ready") throw new Error("Initial game is missing.");
			const oldGame = before.resource.game;
			const startItems = oldGame.getSnapshotFn().items.map(({ item, location }) => ({
				item,
				location,
			}));
			yield* oldGame.runFx(
				spawnItemFx({
					id: "runtime:reset-probe",
					itemUid: "water",
					location: {
						scope: "board",
						space: 1,
						position: {
							x: 0,
							y: 0,
						},
					},
				}),
			);
			yield* oldGame.runFx(
				setSpeedUpGameplayFx({
					enabled: true,
				}),
			);
			expect(oldGame.getSnapshotFn().items).toHaveLength(startItems.length + 1);

			yield* owner.resetFx(project, oldGame);
			const after = yield* SubscriptionRef.get(owner.state);
			if (after.type !== "ready") throw new Error("Reset game is missing.");
			expect(after.resource.game).not.toBe(oldGame);
			expect(
				after.resource.game.getSnapshotFn().items.map(({ item, location }) => ({
					item,
					location,
				})),
			).toEqual(startItems);
			expect(after.resource.game.getSnapshotFn().cheats.speedUpGameplay).toBe(false);
			expect(after.resource.game.getSnapshotFn().jobs).toEqual([]);
			expect(after.resource.game.getSnapshotFn().jobQueue).toEqual([]);
			yield* owner.resetFx(project, oldGame);
			expect(yield* SubscriptionRef.get(owner.state)).toBe(after);
			yield* owner.releaseCurrentFx;
			yield* owner.resetFx(project, after.resource.game);
			expect(yield* SubscriptionRef.get(owner.state)).toEqual({
				type: "idle",
			});
		}),
	);

	it.effect("publishes a replacement only after the exact previous revision is discarded", () =>
		Effect.gen(function* () {
			const releaseGate = yield* Deferred.make<void>();
			const releaseEntered = yield* Deferred.make<void>();
			const events: string[] = [];
			const createResourceFx = (project: ProjectPayloadSchema.Type) =>
				Effect.gen(function* () {
					events.push(`create-${project.revision}`);
					const game = yield* createEditorBoardGameFx({
						project,
					}).pipe(
						Effect.provideService(
							ProjectResourceUrls,
							Effect.runSync(
								createHttpProjectResourceUrlsFx({
									baseUrl: "http://localhost/api",
								}),
							),
						),
						Effect.provideService(
							ApplicationDiagnostics,
							Effect.runSync(
								createTestApplicationDiagnosticsFx(() =>
									typeof window === "undefined"
										? undefined
										: readTestRendererApiFn()?.diagnostics,
								),
							),
						),
					);
					const resource = yield* createGameEngineResourceFx(game);
					if (project.revision !== 1) {
						const disposeWithoutSaveFx = Effect.sync(() => {
							events.push(`release-${project.revision}`);
						}).pipe(Effect.andThen(game.disposeWithoutSaveFx));
						return {
							...resource,
							game: {
								...resource.game,
								disposeFx: disposeWithoutSaveFx,
								disposeWithoutSaveFx,
							},
						} satisfies GameEngineResource<EditorBoardGame>;
					}
					const disposeWithoutSaveFx = Effect.sync(() => {
						events.push("release-start-1");
					}).pipe(
						Effect.andThen(Deferred.succeed(releaseEntered, undefined)),
						Effect.andThen(Deferred.await(releaseGate)),
						Effect.andThen(game.disposeWithoutSaveFx),
					);
					return {
						...resource,
						game: {
							...resource.game,
							disposeFx: disposeWithoutSaveFx,
							disposeWithoutSaveFx,
						},
					} satisfies GameEngineResource<EditorBoardGame>;
				});
			const owner = yield* createEditorBoardGameResourceFx({
				createResourceFx,
			}).pipe(
				Effect.provideService(
					ProjectResourceUrls,
					Effect.runSync(
						createHttpProjectResourceUrlsFx({
							baseUrl: "http://localhost/api",
						}),
					),
				),
				Effect.provideService(
					ApplicationDiagnostics,
					Effect.runSync(
						createTestApplicationDiagnosticsFx(() =>
							typeof window === "undefined"
								? undefined
								: readTestRendererApiFn()?.diagnostics,
						),
					),
				),
			);

			yield* owner.syncFx(createProject(1));
			yield* owner.syncFx(createProject(1));
			const replacement = yield* owner.syncFx(createProject(2)).pipe(Effect.forkChild);
			yield* Deferred.await(releaseEntered);

			expect(events).toEqual([
				"create-1",
				"release-start-1",
			]);
			expect(yield* SubscriptionRef.get(owner.state)).toEqual({
				type: "loading",
				projectId: "editor-board",
				projectRevision: 2,
			});

			yield* Deferred.succeed(releaseGate, undefined);
			yield* Fiber.join(replacement);
			const state = yield* SubscriptionRef.get(owner.state);
			expect(state.type).toBe("ready");
			if (state.type !== "ready") throw new Error("Replacement editor game is missing.");
			expect(state.resource.game.projectRevision).toBe(2);
			expect(events).toEqual([
				"create-1",
				"release-start-1",
				"create-2",
			]);

			yield* owner.releaseCurrentFx;
			yield* owner.releaseCurrentFx;
			expect(events).toEqual([
				"create-1",
				"release-start-1",
				"create-2",
				"release-2",
			]);
		}),
	);

	it.effect("advances a version-noop revision without replacing the game session", () =>
		Effect.gen(function* () {
			const created: number[] = [];
			const released: number[] = [];
			const createResourceFx = (project: ProjectPayloadSchema.Type) =>
				Effect.gen(function* () {
					created.push(project.revision);
					const game = yield* createEditorBoardGameFx({
						project,
					}).pipe(
						Effect.provideService(
							ProjectResourceUrls,
							Effect.runSync(
								createHttpProjectResourceUrlsFx({
									baseUrl: "http://localhost/api",
								}),
							),
						),
						Effect.provideService(
							ApplicationDiagnostics,
							Effect.runSync(
								createTestApplicationDiagnosticsFx(() =>
									typeof window === "undefined"
										? undefined
										: readTestRendererApiFn()?.diagnostics,
								),
							),
						),
					);
					const resource = yield* createGameEngineResourceFx(game);
					const disposeWithoutSaveFx = Effect.sync(() => {
						released.push(project.revision);
					}).pipe(Effect.andThen(game.disposeWithoutSaveFx));
					return {
						...resource,
						game: {
							...resource.game,
							disposeFx: disposeWithoutSaveFx,
							disposeWithoutSaveFx,
						},
					} satisfies GameEngineResource<EditorBoardGame>;
				});
			const owner = yield* createEditorBoardGameResourceFx({
				createResourceFx,
			}).pipe(
				Effect.provideService(
					ProjectResourceUrls,
					Effect.runSync(
						createHttpProjectResourceUrlsFx({
							baseUrl: "http://localhost/api",
						}),
					),
				),
				Effect.provideService(
					ApplicationDiagnostics,
					Effect.runSync(
						createTestApplicationDiagnosticsFx(() =>
							typeof window === "undefined"
								? undefined
								: readTestRendererApiFn()?.diagnostics,
						),
					),
				),
			);
			yield* owner.syncFx(createProject(1));
			const before = yield* SubscriptionRef.get(owner.state);
			if (before.type !== "ready") throw new Error("Initial editor game is missing.");
			const water = editorTestPayload.config.items.water;
			if (water === undefined) throw new Error("Missing water fixture.");
			const project = {
				...createProject(2),
				config: prepareGameConfigFn({
					...editorTestPayload.config,
					items: {
						...editorTestPayload.config.items,
						water: {
							...water,
							description: "Updated author notes",
						},
					},
				}),
			};

			yield* owner.advanceNoopFx(project, 1);

			const after = yield* SubscriptionRef.get(owner.state);
			if (after.type !== "ready") throw new Error("Advanced editor game is missing.");
			expect(created).toEqual([
				1,
			]);
			expect(released).toEqual([]);
			expect(after.resource.game.projectRevision).toBe(2);
			expect(after.resource.game.config.itemById.get("water")?.description).toBe(
				"Updated author notes",
			);
			expect(after.resource.game.runFx).toBe(before.resource.game.runFx);

			yield* owner.releaseCurrentFx;
			expect(released).toEqual([
				1,
			]);
		}),
	);

	it.effect("rebuilds when a version-noop does not follow the running revision", () =>
		Effect.gen(function* () {
			const created: number[] = [];
			const released: number[] = [];
			const createResourceFx = (project: ProjectPayloadSchema.Type) =>
				Effect.gen(function* () {
					created.push(project.revision);
					const game = yield* createEditorBoardGameFx({
						project,
					}).pipe(
						Effect.provideService(
							ProjectResourceUrls,
							Effect.runSync(
								createHttpProjectResourceUrlsFx({
									baseUrl: "http://localhost/api",
								}),
							),
						),
						Effect.provideService(
							ApplicationDiagnostics,
							Effect.runSync(
								createTestApplicationDiagnosticsFx(() =>
									typeof window === "undefined"
										? undefined
										: readTestRendererApiFn()?.diagnostics,
								),
							),
						),
					);
					const resource = yield* createGameEngineResourceFx(game);
					const disposeWithoutSaveFx = Effect.sync(() => {
						released.push(project.revision);
					}).pipe(Effect.andThen(game.disposeWithoutSaveFx));
					return {
						...resource,
						game: {
							...resource.game,
							disposeFx: disposeWithoutSaveFx,
							disposeWithoutSaveFx,
						},
					} satisfies GameEngineResource<EditorBoardGame>;
				});
			const owner = yield* createEditorBoardGameResourceFx({
				createResourceFx,
			}).pipe(
				Effect.provideService(
					ProjectResourceUrls,
					Effect.runSync(
						createHttpProjectResourceUrlsFx({
							baseUrl: "http://localhost/api",
						}),
					),
				),
				Effect.provideService(
					ApplicationDiagnostics,
					Effect.runSync(
						createTestApplicationDiagnosticsFx(() =>
							typeof window === "undefined"
								? undefined
								: readTestRendererApiFn()?.diagnostics,
						),
					),
				),
			);
			yield* owner.syncFx(createProject(1));

			yield* owner.advanceNoopFx(createProject(3), 2);

			const state = yield* SubscriptionRef.get(owner.state);
			expect(state.type).toBe("ready");
			if (state.type !== "ready") throw new Error("Rebuilt editor game is missing.");
			expect(state.resource.game.projectRevision).toBe(3);
			expect(created).toEqual([
				1,
				3,
			]);
			expect(released).toEqual([
				1,
			]);
		}),
	);

	it.effect(
		"keeps a failed disposal visible and retries it before creating the next revision",
		() =>
			Effect.gen(function* () {
				const disposalError = new Error("revision disposal failed");
				const revokeObjectUrl = vi.spyOn(URL, "revokeObjectURL");
				const created: number[] = [];
				let failFirstDisposal = true;
				const createResourceFx = (project: ProjectPayloadSchema.Type) =>
					Effect.gen(function* () {
						created.push(project.revision);
						const game = yield* createEditorBoardGameFx({
							project,
						}).pipe(
							Effect.provideService(
								ProjectResourceUrls,
								Effect.runSync(
									createHttpProjectResourceUrlsFx({
										baseUrl: "http://localhost/api",
									}),
								),
							),
							Effect.provideService(
								ApplicationDiagnostics,
								Effect.runSync(
									createTestApplicationDiagnosticsFx(() =>
										typeof window === "undefined"
											? undefined
											: readTestRendererApiFn()?.diagnostics,
									),
								),
							),
						);
						const resource = yield* createGameEngineResourceFx(game);
						if (project.revision !== 1) return resource;
						const disposeWithoutSaveFx = Effect.suspend(() => {
							if (failFirstDisposal) {
								failFirstDisposal = false;
								return Effect.fail(disposalError);
							}
							return game.disposeWithoutSaveFx;
						});
						return {
							...resource,
							game: {
								...resource.game,
								disposeFx: disposeWithoutSaveFx,
								disposeWithoutSaveFx,
							},
						} satisfies GameEngineResource<EditorBoardGame>;
					});
				const owner = yield* createEditorBoardGameResourceFx({
					createResourceFx,
				}).pipe(
					Effect.provideService(
						ProjectResourceUrls,
						Effect.runSync(
							createHttpProjectResourceUrlsFx({
								baseUrl: "http://localhost/api",
							}),
						),
					),
					Effect.provideService(
						ApplicationDiagnostics,
						Effect.runSync(
							createTestApplicationDiagnosticsFx(() =>
								typeof window === "undefined"
									? undefined
									: readTestRendererApiFn()?.diagnostics,
							),
						),
					),
				);

				yield* owner.syncFx(createProject(1));
				yield* owner.syncFx(createProject(2));
				const failed = yield* SubscriptionRef.get(owner.state);
				expect(failed).toEqual({
					type: "failed",
					projectId: "editor-board",
					projectRevision: 2,
					error: disposalError,
				});
				expect(created).toEqual([
					1,
				]);
				expect(revokeObjectUrl).not.toHaveBeenCalled();

				yield* owner.syncFx(createProject(1));
				expect(yield* SubscriptionRef.get(owner.state)).toEqual(failed);
				expect(created).toEqual([
					1,
				]);

				yield* owner.syncFx(createProject(2));
				const recovered = yield* SubscriptionRef.get(owner.state);
				expect(recovered.type).toBe("ready");
				if (recovered.type !== "ready")
					throw new Error("Recovered editor game is missing.");
				expect(recovered.resource.game.projectRevision).toBe(2);
				expect(created).toEqual([
					1,
					2,
				]);
				expect(revokeObjectUrl).not.toHaveBeenCalled();

				yield* owner.releaseCurrentFx;
			}),
	);

	it.effect("keeps a failed newer creation visible when a stale revision arrives", () =>
		Effect.gen(function* () {
			const creationError = new Error("revision creation failed");
			const created: number[] = [];
			let failRevisionTwo = true;
			const createResourceFx = (project: ProjectPayloadSchema.Type) =>
				Effect.gen(function* () {
					created.push(project.revision);
					if (project.revision === 2 && failRevisionTwo) {
						failRevisionTwo = false;
						return yield* Effect.fail(creationError);
					}
					const game = yield* createEditorBoardGameFx({
						project,
					}).pipe(
						Effect.provideService(
							ProjectResourceUrls,
							Effect.runSync(
								createHttpProjectResourceUrlsFx({
									baseUrl: "http://localhost/api",
								}),
							),
						),
						Effect.provideService(
							ApplicationDiagnostics,
							Effect.runSync(
								createTestApplicationDiagnosticsFx(() =>
									typeof window === "undefined"
										? undefined
										: readTestRendererApiFn()?.diagnostics,
								),
							),
						),
					);
					return yield* createGameEngineResourceFx(game);
				});
			const owner = yield* createEditorBoardGameResourceFx({
				createResourceFx,
			}).pipe(
				Effect.provideService(
					ProjectResourceUrls,
					Effect.runSync(
						createHttpProjectResourceUrlsFx({
							baseUrl: "http://localhost/api",
						}),
					),
				),
				Effect.provideService(
					ApplicationDiagnostics,
					Effect.runSync(
						createTestApplicationDiagnosticsFx(() =>
							typeof window === "undefined"
								? undefined
								: readTestRendererApiFn()?.diagnostics,
						),
					),
				),
			);

			yield* owner.syncFx(createProject(1));
			yield* owner.syncFx(createProject(2));
			const failed = yield* SubscriptionRef.get(owner.state);
			expect(failed).toEqual({
				type: "failed",
				projectId: "editor-board",
				projectRevision: 2,
				error: creationError,
			});
			expect(created).toEqual([
				1,
				2,
			]);

			yield* owner.syncFx(createProject(1));
			expect(yield* SubscriptionRef.get(owner.state)).toEqual(failed);
			expect(created).toEqual([
				1,
				2,
			]);

			yield* owner.syncFx(createProject(2));
			const recovered = yield* SubscriptionRef.get(owner.state);
			expect(recovered.type).toBe("ready");
			if (recovered.type !== "ready") throw new Error("Revision 2 did not recover.");
			expect(recovered.resource.game.projectRevision).toBe(2);
			expect(created).toEqual([
				1,
				2,
				2,
			]);

			yield* owner.releaseCurrentFx;
		}),
	);
});
