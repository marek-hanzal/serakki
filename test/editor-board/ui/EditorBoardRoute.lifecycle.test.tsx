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
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { publishEditorProjectFx } from "~/authoring-session/fx/publishEditorProjectFx";
import { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";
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
vi.mock("~/game-shell/ui/PlayableGameShell", async () => {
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

it("settles Detail close when publication replaces the Board and retires the next Detail on reset", async () => {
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
	const firstItem = first.resource.game.getSnapshotFn().items[0];
	const templateUid = project.config.start.spaces[0]?.templateUid;
	if (firstItem === undefined || templateUid === undefined)
		throw new Error("Initial Board is incomplete.");
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	registry.set(EditorBoardGameResourceOwnerAtom, owner);
	registry.mount(EditorProjectAtom(project.projectId));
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
			await Effect.runPromise(
				first.resource.game.runFx(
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
			const revision = project.revision + 1;
			const title = "Renamed Board";
			project = {
				...project,
				title,
				revision,
				updatedAtMs: revision,
				config: {
					...project.config,
					meta: {
						...project.config.meta,
						title,
					},
				},
			};
			await Effect.runPromise(
				publishEditorProjectFx(project.projectId, {
					project,
				}).pipe(
					Effect.provideService(EditorBoardGameResource, owner),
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
		expect(published.resource.game.projectRevision).toBe(project.revision);
		expect(published.resource.game.config.meta.title).toBe("Renamed Board");
		expect(providerMounts).toBe(2);
		expect(readControlFn().state).toEqual({
			phase: "closed",
		});
		const nextItem = published.resource.game.getSnapshotFn().items[0];
		if (nextItem === undefined) throw new Error("Published Board item is missing.");
		expect(nextItem.id).not.toBe(firstItem.id);
		await act(async () => {
			Effect.runSync(
				readControlFn().openItemDetailFx({
					itemId: nextItem.id,
				}),
			);
		});
		expect(readControlFn().state.phase).toBe("entering");
		await act(async () => {
			await Effect.runPromise(owner.resetFx(project, published.resource.game));
		});
		const reset = Effect.runSync(SubscriptionRef.get(owner.state));
		if (reset.type !== "ready") throw new Error("Reset Board is missing.");
		expect(reset.resource.game.diagnosticSessionId).not.toBe(
			published.resource.game.diagnosticSessionId,
		);
		expect(providerMounts).toBe(3);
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
