// @vitest-environment jsdom
import { createStudioProjectRoute } from "~studio/studio-entry/route/createStudioProjectRoute";
import { createStudioProjectIdItemsItemUidRouteFn } from "~studio/studio-entry/ui/createStudioProjectIdItemsItemUidRouteFn";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { parseVersionFn } from "~/game-version/fn/parseVersionFn";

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

import { StudioUnsavedChanges } from "~studio/authoring-session/service/StudioUnsavedChanges";
import { useStudioNavigationBlocker } from "~studio/authoring-shell/ui/useStudioNavigationBlocker";
import type { StudioBoardGameResource } from "~studio/studio-board/service/StudioBoardGameResource";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { type ProjectWriteAdmissionService } from "~studio/project-authoring/type/ProjectWriteAdmissionService";
import {
	studioTestResources,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";
import { createTestRendererRuntime } from "~test/support/createTestRendererRuntime";
import { UnusedStudioProjectRepository } from "~test/support/UnusedStudioProjectRepository";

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
		title: studioTestPayload.config.meta.title,
		version: parseVersionFn(studioTestPayload.version),
		createdAtMs: 1,
		updatedAtMs: 2,
		revision: 2,
		config: prepareGameConfigFn(studioTestPayload.config),
		resources: studioTestResources,
	};
	const releaseGate = Effect.runSync(Deferred.make<void>());
	const releaseStarted = Effect.runSync(Deferred.make<void>());
	const writeGate = Effect.runSync(Deferred.make<void>());
	const writeStarted = Effect.runSync(Deferred.make<void>());
	const writeFx = Deferred.succeed(writeStarted, undefined).pipe(
		Effect.andThen(Deferred.await(writeGate)),
	);
	const syncFx = vi.fn(() => Effect.void);
	const board: StudioBoardGameResource = {
		manualMode: Effect.runSync(SubscriptionRef.make(false)),
		setModeFx: () => Effect.void,
		runCommandsFx: () =>
			Effect.succeed({
				status: "success" as const,
				steps: [],
				text: "",
				screenshots: [],
			}),
		registerSceneCaptureFn: () => () => undefined,
		state: Effect.runSync(
			SubscriptionRef.make<StudioBoardGameResource.State>({
				type: "idle",
			}),
		),
		resetFx: () => Effect.void,
		syncFx,
		publishFx: () => Effect.void,
		shutdownFx: Effect.void,
		releaseCurrentFx: Deferred.succeed(releaseStarted, undefined).pipe(
			Effect.andThen(Deferred.await(releaseGate)),
		),
	};
	const { rendererRuntime, atomRegistry } = createTestRendererRuntime({
		studioBoardGameResource: board,
		createResourceFx: () => Effect.never,
		studioProjectRepository: {
			...UnusedStudioProjectRepository,
			awaitIdleFx: Effect.void,
			awaitProjectIdleFx: () => Effect.void,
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
	Object.defineProperty(window, "serakkiStudio", {
		configurable: true,
		value: {
			studio: {
				refreshProjectFn,
			},
		},
	});
	const unsaved = rendererRuntime.runSync(StudioUnsavedChanges);
	const admission = rendererRuntime.runSync(ProjectWriteAdmission);
	state.writeAdmission = admission;
	const Shell = () => {
		useStudioNavigationBlocker();
		return createElement(Outlet);
	};
	const rootRoute = createRootRoute();
	const projectParams = createStudioProjectRoute("/desktop/studio/$projectId").options.params;
	const itemParams = createStudioProjectIdItemsItemUidRouteFn(
		"/desktop/studio/$projectId/items/$itemUid",
	).options.params;
	const parseProjectFn = projectParams?.parse;
	const stringifyProjectFn = projectParams?.stringify;
	const parseItemFn = itemParams?.parse;
	const stringifyItemFn = itemParams?.stringify;
	if (
		parseProjectFn === undefined ||
		stringifyProjectFn === undefined ||
		parseItemFn === undefined ||
		stringifyItemFn === undefined
	)
		throw new Error("Missing native Studio route parameter handlers.");

	const studio = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/studio/$projectId",
		component: Shell,
		params: {
			parse: (raw) => parseProjectFn(raw),
			stringify: (params) => stringifyProjectFn(params),
		},
		loader: ({ params }) =>
			params.projectId === "project-two" ? navigationLoader?.() : undefined,
	});
	const leaf = (path: "draft" | "board") =>
		createRoute({
			getParentRoute: () => studio,
			path,
			component: () => createElement("p", null, path),
		});
	const item = createRoute({
		getParentRoute: () => studio,
		path: "items/$itemUid",
		params: {
			parse: (raw) => parseItemFn(raw),
			stringify: (params) => stringifyItemFn(params),
		},
		component: () => createElement(Outlet),
	});
	const itemSection = createRoute({
		getParentRoute: () => item,
		path: "detail/$sectionId",
		component: () => createElement("p", null, "Item section"),
	});

	const router = createRouter({
		routeTree: rootRoute.addChildren([
			studio.addChildren([
				leaf("draft"),
				leaf("board"),
				item.addChildren([
					itemSection,
				]),
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				"/desktop/studio/project-one/draft",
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
		Reflect.deleteProperty(window, "serakkiStudio");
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
