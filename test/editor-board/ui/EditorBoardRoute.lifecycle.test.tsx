// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Effect, Layer, SubscriptionRef } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, useLayoutEffect, type PropsWithChildren } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { applyBoardTemplateFx } from "~/board-template/fx/applyBoardTemplateFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorBoardGameResourceOwnerAtom } from "~/editor-board/atom/EditorBoardGameResourceOwnerAtom";
import { createEditorBoardGameResourceFx } from "~/editor-board/fx/createEditorBoardGameResourceFx";
import { GameAudioContext } from "~/game-audio/context/GameAudioContext";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import { useItemDetailControl } from "~/item-detail-frame/ui/useItemDetailControl";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { failedCreationProject } from "../fx/createEditorBoardGameResourceFx.release.test/failedCreationProject";

let project = {
	...failedCreationProject,
	config: {
		...failedCreationProject.config,
		meta: {
			...failedCreationProject.config.meta,
			id: failedCreationProject.projectId,
		},
	},
};
let control: ItemDetailControl | undefined;
let providerMounts = 0;
const readControlFn = () => {
	if (control === undefined) throw new Error("Detail control is missing.");
	return control;
};
const DetailProbe = () => {
	control = useItemDetailControl();
	useLayoutEffect(() => {
		providerMounts += 1;
	}, []);
	return null;
};
vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => project,
}));
vi.mock("~/authoring-shell/ui/EditorSectionPage", () => ({
	EditorSectionPage: ({ children }: PropsWithChildren) => children,
}));
vi.mock("~/editor-board/ui/EditorBoardToolbar", () => ({
	EditorBoardToolbar: () => null,
}));
vi.mock("~/game-shell/ui/PlayableGameResources", () => {
	const control = {
		playSfxEventFn: () => undefined,
		requestDetailMusicFn: () => undefined,
	};
	return {
		PlayableGameResources: ({ children }: PropsWithChildren) => (
			<GameAudioContext.Provider value={control}>{children}</GameAudioContext.Provider>
		),
	};
});
vi.mock("~/game-shell/ui/GameShell", async () => {
	const { ItemDetailProvider } = await import("~/item-detail-frame/ui/ItemDetailProvider");
	const { useGameEngine } = await import("~/game-presentation/ui/useGameEngine");
	return {
		// Keep the authoritative Detail owner; native Pixi/audio do not decide its session lifetime.
		PlayableGameShell: ({ children }: PropsWithChildren) => (
			<ItemDetailProvider game={useGameEngine()}>{children}</ItemDetailProvider>
		),
	};
});
vi.mock("@tanstack/react-router", async (importOriginal) => ({
	...(await importOriginal<typeof import("@tanstack/react-router")>()),
	Outlet: () => <DetailProbe />,
}));
import { StudioProjectIdBoardView } from "~/editor-entry/ui/StudioProjectIdBoardView";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("retains Detail across a metadata noop and retires it when a coalesced reset replaces the Board session", async () => {
	Effect.runSync(RendererRuntime.installFx(Layer.empty));
	let identity = 0;
	const owner = await Effect.runPromise(
		createEditorBoardGameResourceFx().pipe(
			Effect.provideService(ProjectResourceUrls, {
				openSessionFx: Effect.succeed({
					readUrlFn: ({ resourceUid }: ProjectResourceUrls.Identity) => resourceUid,
				}),
			}),
			Effect.provideService(ApplicationDiagnostics, {
				writeApplicationLogFx: () => Effect.void,
				writeDiagnosticRecordFx: () => Effect.void,
			}),
			Effect.provideService(
				RuntimeIdentityFx,
				Effect.sync(() => `board-route:${++identity}`),
			),
		),
	);
	await Effect.runPromise(owner.syncFx(project));
	await Effect.runPromise(owner.setModeFx("manual"));
	const first = Effect.runSync(SubscriptionRef.get(owner.state));
	if (first.type !== "ready") throw new Error("Initial Board is missing.");
	const templateUid = project.config.start.spaces[0]?.templateUid;
	if (templateUid === undefined) throw new Error("Initial Board template is missing.");
	await Effect.runPromise(
		first.resource.game.runFx(
			applyBoardTemplateFx({
				templateUid,
			}),
		),
	);
	expect(first.resource.game.getTransitionSnapshotFn().events).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				type: "board:template-applied",
			}),
		]),
	);
	const firstItem = first.resource.game.getSnapshotFn().items[0];
	if (firstItem === undefined) throw new Error("Initial Board item is missing.");
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	registry.set(EditorBoardGameResourceOwnerAtom, owner);
	const root = createRoot(document.createElement("div"));
	const Board = StudioProjectIdBoardView.component;
	if (Board === undefined) throw new Error("Board route component is missing.");
	try {
		await act(async () =>
			root.render(
				<RegistryContext.Provider value={registry}>
					<Board />
				</RegistryContext.Provider>,
			),
		);
		await act(async () => {
			Effect.runSync(
				readControlFn().openItemDetailFx({
					itemId: firstItem.id,
				}),
			);
		});
		const opened = readControlFn().state;
		if (opened.phase !== "entering") throw new Error("Detail did not enter.");
		await act(async () => Effect.runSync(readControlFn().completeEnterFx(opened.generation)));
		await act(async () => {
			const previousRevision = project.revision;
			const title = "Renamed Board";
			project = {
				...project,
				title,
				updatedAtMs: previousRevision + 1,
				revision: previousRevision + 1,
				config: {
					...project.config,
					meta: {
						...project.config.meta,
						title,
					},
				},
			};
			await Effect.runPromise(owner.advanceNoopFx(project, previousRevision));
		});
		const advanced = Effect.runSync(SubscriptionRef.get(owner.state));
		if (advanced.type !== "ready") throw new Error("Advanced Board is missing.");
		expect(advanced.resource.game.diagnosticSessionId).toBe(
			first.resource.game.diagnosticSessionId,
		);
		expect(providerMounts).toBe(1);
		expect(readControlFn().state).toMatchObject({
			phase: "open",
			target: {
				itemId: firstItem.id,
			},
		});
		await act(async () => {
			await Effect.runPromise(
				advanced.resource.game.runFx(
					applyBoardTemplateFx({
						templateUid,
					}),
				),
			);
		});
		expect(readControlFn().state).toMatchObject({
			phase: "exiting",
			restoreFocus: false,
			exitDelayMs: 360,
		});
		const closing = Effect.runPromise(
			readControlFn().closeFx({
				exitDelayMs: 360,
				restoreFocus: false,
			}),
		);
		await act(async () => {
			await Effect.runPromise(owner.resetFx(project, advanced.resource.game));
		});
		await closing;
		const reset = Effect.runSync(SubscriptionRef.get(owner.state));
		if (reset.type !== "ready") throw new Error("Reset Board is missing.");
		expect(reset.resource.game.diagnosticSessionId).not.toBe(
			first.resource.game.diagnosticSessionId,
		);
		expect(
			reset.resource.game.getSnapshotFn().items.some((item) => item.id === firstItem.id),
		).toBe(false);
		expect(providerMounts).toBe(2);
		expect(readControlFn().state).toEqual({
			phase: "closed",
		});
	} finally {
		await act(async () => root.unmount());
		registry.dispose();
		await Effect.runPromise(owner.shutdownFx);
		await RendererRuntime.dispose();
	}
});
