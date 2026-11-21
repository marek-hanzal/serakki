// @vitest-environment jsdom
import { readControlFn, state } from "./StudioBoardRoute.lifecycle.test/fixture";

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Effect, Exit, Layer, Scope, SubscriptionRef } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { publishStudioProjectFx } from "~studio/authoring-session/fx/publishStudioProjectFx";
import { StudioBoardGameResource } from "~studio/studio-board/service/StudioBoardGameResource";
import { StudioBoardGameResourceOwnerAtom } from "~studio/studio-board/atom/StudioBoardGameResourceOwnerAtom";
import { createStudioBoardGameResourceFx } from "~studio/studio-board/fx/createStudioBoardGameResourceFx";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { GameLanguageAtom } from "~/game-language/atom/GameLanguageAtom";

import { StudioBoardRoute } from "~studio/studio-board/ui/StudioBoardRoute";

let transportScope: Scope.Closeable;
beforeEach(async () => {
	transportScope = Effect.runSync(Scope.make());
	const transport = await Effect.runPromise(
		createGameWorkerTransportFixtureFx().pipe(Scope.provide(transportScope)),
	);
	vi.stubGlobal("Worker", transport.Worker);
});
afterEach(async () => {
	await Effect.runPromise(Scope.close(transportScope, Exit.void));
	vi.unstubAllGlobals();
});

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("settles Detail close when publication replaces the Board and retires the next Detail on reset", async () => {
	Effect.runSync(RendererRuntime.installFx(Layer.empty));
	const owner = await Effect.runPromise(
		createStudioBoardGameResourceFx().pipe(
			Effect.provideService(RendererLifecycle, IdleRendererLifecycle),
			Effect.provideService(ProjectResourceUrls, {
				openSessionFx: () =>
					Effect.succeed({
						readUrlFn: ({ resourceUid }: ProjectResourceUrls.Identity) =>
							String(resourceUid),
					}),
			}),
			Effect.provideService(ApplicationDiagnostics, {
				writeApplicationLogFx: () => Effect.void,
				writeDiagnosticRecordFx: () => Effect.void,
			}),
		),
	);
	await Effect.runPromise(owner.syncFx(state.project));
	const first = Effect.runSync(SubscriptionRef.get(owner.state));
	if (first.type !== "ready") throw new Error("Initial Board is missing.");
	await Effect.runPromise(owner.setModeFx("manual", first.resource.game));
	const stopBoards = [
		first.resource.game.observeBoardFn(),
	];
	await first.resource.game.requestFn({
		op: "session.activate",
		payload: {},
	});
	// Board clicks use applied actors; tool reads may settle before that first UI publication.
	await vi.waitFor(() => expect(first.resource.game.getViewFn().view.board).not.toBeNull());
	const firstItem = first.resource.game.getViewFn().view.board?.actors[0];
	const spaceUid = state.project.config.start.initialSpaceUids[0];
	if (firstItem === undefined || spaceUid === undefined)
		throw new Error("Initial Board is incomplete.");
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	registry.set(StudioBoardGameResourceOwnerAtom, owner);
	registry.set(GameLanguageAtom, "zh-Hans");
	registry.mount(StudioProjectAtom(state.project.projectId));
	const root = createRoot(document.createElement("div"));
	try {
		await act(async () =>
			root.render(
				<RegistryContext.Provider value={registry}>
					<StudioBoardRoute />
				</RegistryContext.Provider>,
			),
		);
		await act(async () => {
			await Effect.runPromise(
				readControlFn().openItemDetailFx({
					itemId: firstItem.id,
				}),
			);
		});
		const opened = readControlFn().state;
		if (opened.phase !== "entering") throw new Error("Detail did not enter.");
		await act(async () => Effect.runSync(readControlFn().completeEnterFx(opened.generation)));
		const detailOwner = readControlFn();
		const view = first.resource.game.getViewFn();
		const sourceProject = state.project;
		expect(state.previewLanguage).toBe("en");
		await act(async () => {
			if (state.changePreviewLanguageFn === undefined)
				throw new Error("Preview language control is missing.");
			state.changePreviewLanguageFn("cs");
		});
		expect(state.previewLanguage).toBe("cs");
		expect(state.toolbarLanguage).toBe("en");
		expect(registry.get(GameLanguageAtom)).toBe("zh-Hans");
		expect(Effect.runSync(SubscriptionRef.get(owner.state))).toBe(first);
		expect(first.resource.game.getViewFn()).toBe(view);
		expect(state.project).toBe(sourceProject);
		expect(readControlFn()).toBe(detailOwner);
		expect(state.providerMounts).toBe(1);
		await act(async () => {
			await first.resource.game.requestFn({
				op: "studio.resetSpace",
				payload: {
					space: first.resource.game.getStatusFn().currentSpace,
					spaceUid,
				},
			});
		});
		expect(readControlFn().state).toMatchObject({
			phase: "exiting",
			restoreFocus: false,
		});
		const closeAtom = readControlFn().closeAtom;
		expect(registry.get(closeAtom).waiting).toBe(true);
		const closing = Effect.runPromise(
			AtomRegistry.getResult(registry, closeAtom, {
				suspendOnWaiting: true,
			}),
		);
		await act(async () => {
			const revision = state.project.revision + 1;
			const title = "Renamed Board";
			state.project = {
				...state.project,
				title,
				revision,
				updatedAtMs: revision,
				config: {
					...state.project.config,
					meta: {
						...state.project.config.meta,
						title,
					},
				},
			};
			await Effect.runPromise(
				publishStudioProjectFx(state.project.projectId, {
					project: state.project,
				}).pipe(
					Effect.provideService(StudioBoardGameResource, owner),
					Effect.provideService(AtomRegistry.AtomRegistry, registry),
				),
			);
		});
		await closing;
		const published = Effect.runSync(SubscriptionRef.get(owner.state));
		if (published.type !== "ready") throw new Error("Published Board is missing.");
		expect(published.resource.game.diagnosticSessionId).not.toBe(
			first.resource.game.diagnosticSessionId,
		);
		expect(published.resource.game.projectRevision).toBe(state.project.revision);
		expect(published.resource.game.config.meta.title).toBe("Renamed Board");
		expect(state.providerMounts).toBe(2);
		expect(state.previewLanguage).toBe("cs");
		expect(state.selectedPreviewLanguage).toBe("cs");
		expect(readControlFn().state).toEqual({
			phase: "closed",
		});
		stopBoards.push(published.resource.game.observeBoardFn());
		await act(async () => {
			await published.resource.game.requestFn({
				op: "session.activate",
				payload: {},
			});
			await vi.waitFor(() =>
				expect(published.resource.game.getViewFn().view.board).not.toBeNull(),
			);
		});
		const nextItem = published.resource.game.getViewFn().view.board?.actors[0];
		if (nextItem === undefined) throw new Error("Published Board item is missing.");
		expect([
			published.resource.game.diagnosticSessionId,
			nextItem.id,
		]).not.toEqual([
			first.resource.game.diagnosticSessionId,
			firstItem.id,
		]);
		await act(async () => {
			await Effect.runPromise(
				readControlFn().openItemDetailFx({
					itemId: nextItem.id,
				}),
			);
		});
		expect(readControlFn().state.phase).toBe("entering");
		await act(async () => {
			await Effect.runPromise(owner.resetFx(state.project, published.resource.game));
		});
		const reset = Effect.runSync(SubscriptionRef.get(owner.state));
		if (reset.type !== "ready") throw new Error("Reset Board is missing.");
		expect(reset.resource.game.diagnosticSessionId).not.toBe(
			published.resource.game.diagnosticSessionId,
		);
		expect(state.providerMounts).toBe(3);
		expect(state.previewLanguage).toBe("cs");
		expect(state.selectedPreviewLanguage).toBe("cs");
		expect(registry.get(GameLanguageAtom)).toBe("zh-Hans");
		expect(readControlFn().state).toEqual({
			phase: "closed",
		});
	} finally {
		for (const stopBoard of stopBoards) stopBoard();
		await act(async () => root.unmount());
		registry.dispose();
		await Effect.runPromise(owner.shutdownFx);
		await RendererRuntime.dispose();
	}
});
