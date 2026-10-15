import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { TestRendererApi } from "~test/support/type/TestRendererApi";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { parseVersionFn } from "~/game-version/fn/parseVersionFn";
import { RegistryContext } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { Deferred, Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, vi } from "vitest";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorUnsavedChanges } from "~/authoring-session/service/EditorUnsavedChanges";
import { useEditorNavigationBlocker } from "~/authoring-shell/ui/useEditorNavigationBlocker";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";

import { useProjectIdentityRenameController } from "~/project-authoring/ui/useProjectIdentityRenameController";
import {
	editorTestResources,
	editorTestPayload,
} from "~test/project-authoring/support/editorTestPayload";

const project: ProjectPayloadSchema.Type = {
	projectId: "project-one",
	title: editorTestPayload.config.meta.title,
	version: parseVersionFn(editorTestPayload.version),
	createdAtMs: 1,
	updatedAtMs: 2,
	revision: 2,
	config: prepareGameConfigFn({
		...editorTestPayload.config,
		meta: {
			...editorTestPayload.config.meta,
			id: "project-one",
		},
	}),
	resources: editorTestResources,
};

/** Keeps only Electron responses and route completion controllable; the controller and admission are real. */
export const mountIdentityRenameFn = async (outcome: "success" | "failure" = "success") => {
	const commitGate = Effect.runSync(Deferred.make<void>());
	const routeGate = Effect.runSync(Deferred.make<void>());
	const routeStarted = Effect.runSync(Deferred.make<void>());
	let physicalId = project.projectId;
	const replaceConfigFn = vi.fn<TestRendererApi.Api["editor"]["replaceConfigFn"]>(
		async (request) => {
			await Effect.runPromise(Deferred.await(commitGate));
			if (outcome === "failure")
				return {
					type: "failure",
					error: {
						operation: "replace-config",
						message: "Rename failed.",
					},
				};
			physicalId = GameConfigSchema.parse(request.config).meta.id;
			return {
				type: "success",
				value: {
					projectId: physicalId,
					title: project.title,
					version: project.version,
					createdAtMs: 1,
					updatedAtMs: 3,
					previousRevision: 2,
					revision: 3,
					config: request.config,
				},
			};
		},
	);
	const awaitIdleFn = vi.fn(async () => ({
		type: "success",
		value: undefined,
	}));
	const originalSerakki = Object.getOwnPropertyDescriptor(window, "serakki");
	Object.defineProperty(window, "serakki", {
		configurable: true,
		value: {
			editor: {
				replaceConfigFn,
				awaitIdleFn,
			},
		},
	});
	let controller!: useProjectIdentityRenameController.Output;
	const Shell = () => {
		useEditorNavigationBlocker();
		controller = useProjectIdentityRenameController({
			project,
		});
		return createElement("p", null, "Identity");
	};
	const rootRoute = createRootRoute();
	const editorRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/studio/$projectId/project/detail/$sectionId",
		component: Shell,
		loader: async ({ params }) => {
			if (params.projectId !== "project-two") return;
			Effect.runSync(Deferred.succeed(routeStarted, undefined));
			await Effect.runPromise(Deferred.await(routeGate));
		},
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			editorRoute,
		]),
		history: createMemoryHistory({
			initialEntries: [
				"/desktop/studio/project-one/project/detail/general",
			],
		}),
	});
	await router.load();
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	await act(async () =>
		root.render(
			createElement(
				RegistryContext.Provider,
				{
					value: RendererRuntime.runSync(AtomRegistry.AtomRegistry),
				},
				createElement(RouterProvider, {
					router,
				}),
			),
		),
	);
	await act(async () => controller.openFn());
	return {
		admission: RendererRuntime.runSync(ProjectWriteAdmission),
		owner: RendererRuntime.runSync(EditorUnsavedChanges),
		awaitIdleFn,
		replaceConfigFn,
		router,
		readControllerFn: () => controller,
		readPhysicalIdFn: () => physicalId,
		releaseCommitFn: () => Effect.runSync(Deferred.succeed(commitGate, undefined)),
		releaseRouteFn: () => Effect.runSync(Deferred.succeed(routeGate, undefined)),
		waitRouteFn: () => Effect.runPromise(Deferred.await(routeStarted)),
		unmountFn: async () => {
			Effect.runSync(Deferred.succeed(commitGate, undefined));
			Effect.runSync(Deferred.succeed(routeGate, undefined));
			await act(async () => root.unmount());
			host.remove();
			if (originalSerakki === undefined) Reflect.deleteProperty(window, "serakki");
			else Object.defineProperty(window, "serakki", originalSerakki);
		},
	};
};

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());
