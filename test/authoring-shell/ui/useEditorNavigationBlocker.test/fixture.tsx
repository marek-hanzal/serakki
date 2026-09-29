import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { parseVersionFn } from "~/game-version/fn/parseVersionFn";
// @vitest-environment jsdom

import { RegistryContext } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { Deferred, Effect, SubscriptionRef } from "effect";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, vi } from "vitest";

import { EditorUnsavedChanges } from "~/authoring-session/service/EditorUnsavedChanges";
import { useEditorNavigationBlocker } from "~/authoring-shell/ui/useEditorNavigationBlocker";
import { EditorBoardGameResourceOwnerAtom } from "~/editor-board/atom/EditorBoardGameResourceOwnerAtom";
import type { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";
import {
	ProjectWriteAdmission,
	type ProjectWriteAdmissionService,
} from "~/project-authoring/service/ProjectWriteAdmission";
import {
	editorTestResources,
	editorTestPayload,
} from "~test/project-authoring/support/editorTestPayload";
import { createTestRendererRuntime } from "~test/support/createTestRendererRuntime";
import { UnusedEditorProjectRepository } from "~test/support/UnusedEditorProjectRepository";

const state = vi.hoisted(
	(): {
		writeAdmission: ProjectWriteAdmissionService | undefined;
	} => ({
		writeAdmission: undefined,
	}),
);

vi.mock("~/application-runtime/service/RendererRuntime", () => ({
	RendererRuntime: {
		runSync: () => state.writeAdmission,
	},
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
	state.writeAdmission = undefined;
});

export const createFixture = async (navigationLoader?: () => Promise<void>) => {
	const project = {
		projectId: "project-one",
		title: editorTestPayload.config.meta.title,
		version: parseVersionFn(editorTestPayload.version),
		createdAtMs: 1,
		updatedAtMs: 2,
		revision: 2,
		config: prepareGameConfigFn(editorTestPayload.config),
		resources: editorTestResources,
	};
	const releaseGate = Effect.runSync(Deferred.make<void>());
	const releaseStarted = Effect.runSync(Deferred.make<void>());
	const writeGate = Effect.runSync(Deferred.make<void>());
	const writeStarted = Effect.runSync(Deferred.make<void>());
	const writeFx = Deferred.succeed(writeStarted, undefined).pipe(
		Effect.andThen(Deferred.await(writeGate)),
	);
	const { rendererRuntime, atomRegistry } = createTestRendererRuntime({
		createResourceFx: () => Effect.never,
		editorProjectRepository: {
			...UnusedEditorProjectRepository,
			awaitIdleFx: Effect.void,
			createProjectFx: () => Effect.die("Unexpected project create."),
			deleteItemFx: () => Effect.die("Unexpected item delete."),
			listProjectsFx: Effect.die("Unexpected project list."),
			replaceConfigFx: () => Effect.die("Unexpected config write."),
			replaceResourceFx: () => Effect.die("Unexpected resource write."),
			upsertItemFx: () => Effect.die("Unexpected item write."),
			readProjectFx: () => Effect.succeed(project),
		},
	});
	const refreshProjectFn = vi.fn(async () => {
		await rendererRuntime.runPromise(writeFx);
		return {
			type: "success" as const,
			value: serializeProjectFn(project),
		};
	});
	Object.defineProperty(window, "serakki", {
		configurable: true,
		value: {
			editor: {
				refreshProjectFn,
			},
		},
	});
	const unsaved = rendererRuntime.runSync(EditorUnsavedChanges);
	const admission = rendererRuntime.runSync(ProjectWriteAdmission);
	state.writeAdmission = admission;
	const syncFx = vi.fn(() => Effect.void);
	const board: EditorBoardGameResource = {
		manualMode: Effect.runSync(SubscriptionRef.make(false)),
		setModeFx: () => Effect.void,
		runCommandsFx: () =>
			Effect.succeed({
				text: "",
				screenshots: [],
			}),
		registerSceneCaptureFn: () => () => undefined,
		state: Effect.runSync(
			SubscriptionRef.make<EditorBoardGameResource.State>({
				type: "idle",
			}),
		),
		resetFx: () => Effect.void,
		syncFx,
		publishFx: () => Effect.void,
		advanceNoopFx: () => Effect.void,
		shutdownFx: Effect.void,
		releaseCurrentFx: Deferred.succeed(releaseStarted, undefined).pipe(
			Effect.andThen(Deferred.await(releaseGate)),
		),
	};
	atomRegistry.set(EditorBoardGameResourceOwnerAtom, board);
	const Shell = () => {
		useEditorNavigationBlocker();
		return createElement(Outlet);
	};
	const rootRoute = createRootRoute();
	const editor = createRoute({
		getParentRoute: () => rootRoute,
		path: "/editor/$projectId",
		component: Shell,
		loader: ({ params }) =>
			params.projectId === "project-two" ? navigationLoader?.() : undefined,
	});
	const leaf = (path: "draft") =>
		createRoute({
			getParentRoute: () => editor,
			path,
			component: () => createElement("p", null, path),
		});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			editor.addChildren([
				leaf("draft"),
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				"/editor/project-one/draft",
			],
		}),
		defaultPendingMs: 60_000,
	});
	await router.load();
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	cleanups.push(async () => {
		Effect.runSync(Deferred.succeed(releaseGate, undefined));
		Effect.runSync(Deferred.succeed(writeGate, undefined));
		await act(async () => root.unmount());
		host.remove();
		Reflect.deleteProperty(window, "serakki");
		await rendererRuntime.dispose();
	});
	await act(async () =>
		root.render(
			createElement(
				RegistryContext.Provider,
				{
					value: atomRegistry,
				},
				createElement(RouterProvider, {
					router,
				}),
			),
		),
	);
	return {
		admission,
		project,
		refreshProjectFn,
		releaseGate,
		releaseStarted,
		rendererRuntime,
		router,
		resetFx: () => Effect.void,
		syncFx,
		unsaved,
		writeGate,
		writeStarted,
	};
};
