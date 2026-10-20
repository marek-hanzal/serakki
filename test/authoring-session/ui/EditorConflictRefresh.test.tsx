// @vitest-environment jsdom
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { TestEditorProjectTransport } from "~test/support/type/TestEditorProjectTransport";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

import { Effect } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());

import type { EditorProjectTransport } from "~/project-authoring/type/EditorProjectTransport";
import { RegistryContext, useAtomValue } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { EditorProjectReplacementBoundary } from "~/authoring-session/ui/EditorProjectReplacementBoundary";
import { useEditorProjectRefreshController } from "~/authoring-session/ui/useEditorProjectRefreshController";
import { useProjectFormController } from "~/project-authoring/ui/useProjectFormController";
import { useFormController } from "~/item-authoring/ui/useFormController";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { EditorFormContent } from "~/editor-control/ui/EditorFormContent";

import {
	editorTestConfig,
	editorTestResources,
} from "~test/project-authoring/support/editorTestPayload";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

const projectId = "conflict-refresh";
const projectAtom = EditorProjectAtom(projectId);
vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => useAtomValue(projectAtom),
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it.each([
	[
		"project",
		"SidebarRefresh",
	],
	[
		"item",
		"EditorConflictRefresh",
	],
] as const)(
	"clears a rejected %s save on Refresh and saves against the fresh revision",
	async (kind, refreshMarker) => {
		const project: ProjectPayloadSchema.Type = {
			projectId,
			title: editorTestConfig.meta.title,
			version: {
				major: 1,
				minor: 0,
			},
			createdAtMs: 1,
			updatedAtMs: 1,
			revision: 1,
			config: prepareGameConfigFn(editorTestConfig),
			resources: editorTestResources,
		};
		const fresh = {
			...project,
			revision: 2,
			updatedAtMs: 2,
		};
		const releaseFn = RendererAtomRegistry.mount(projectAtom);
		RendererAtomRegistry.set(projectAtom, {
			replacement: project,
		});
		const { resources: _resources, ...freshCommit } = fresh;
		const writeFn = vi.fn(
			async (request: {
				expectedRevision: number;
				config?: ReturnType<typeof serializeGameConfigFn>;
			}) =>
				request.expectedRevision !== 2
					? {
							type: "failure",
							error: {
								operation: kind === "project" ? "replace-config" : "upsert-item",
								reason: "revision-conflict",
								message:
									"Editor project changed from revision 1 to 2 before this write could commit.",
							},
						}
					: {
							type: "success",
							value: {
								...freshCommit,
								revision: 3,
								previousRevision: 2,
								config: request.config ?? serializeGameConfigFn(fresh.config),
								title: request.config?.meta.title ?? fresh.title,
							},
						},
		);
		const refreshFn = vi.fn(
			async (): Promise<
				EditorProjectTransport.Result<TestEditorProjectTransport.Project>
			> => ({
				type: "success",
				value: serializeProjectFn(fresh),
			}),
		);
		if (kind === "item")
			refreshFn.mockResolvedValueOnce({
				type: "failure",
				error: {
					operation: "refresh-project",
					message: "Could not read project.",
				},
			});
		const logFn = vi.fn(async () => undefined);
		vi.stubGlobal("serakki", {
			lifecycle: {
				readTickTimeFn: async () => performance.now(),
			},
			diagnostics: {
				writeApplicationFn: logFn,
			},
			editor: {
				readProjectFn: async () => ({
					type: "success",
					value: serializeProjectFn(RendererAtomRegistry.get(projectAtom) ?? project),
				}),
				replaceConfigFn: writeFn,
				upsertItemFn: writeFn,
				awaitIdleFn: async () => ({
					type: "success",
					value: undefined,
				}),
				refreshProjectFn: refreshFn,
			},
		});
		vi.stubGlobal("scrollTo", vi.fn());
		let controller!: {
			editFn: () => void;
			saveFn: () => Promise<boolean>;
			error: unknown;
		};
		const ProjectProbe = () => {
			const form = useProjectFormController({
				canActFn: () => true,
				onInvalidDestinationFn: () => undefined,
			});
			controller = {
				editFn: () => form.form.setFieldValue("title", "Changed"),
				saveFn: form.saveFn,
				error: form.error,
			};
			return (
				<EditorFormContent
					error={form.error}
					saveFn={form.saveFn}
				/>
			);
		};
		const ItemProbe = () => {
			const current = useEditorProject();
			const form = useFormController({
				initialItem: current.config.itemById.get("water")!,
				isNew: false,
				onInvalidSectionFn: () => undefined,
			});
			controller = {
				editFn: () => form.form.setFieldValue("title", "Changed"),
				saveFn: form.saveFn,
				error: form.error,
			};
			return (
				<EditorFormContent
					error={form.error}
					saveFn={form.saveFn}
				/>
			);
		};
		const Scene = () => {
			const refresh = useEditorProjectRefreshController({
				projectId,
				blocked: false,
			});
			return (
				<>
					<button
						data-ui="SidebarRefresh"
						onClick={refresh.refreshFn}
					>
						Refresh
					</button>
					{kind === "project" ? <ProjectProbe /> : <ItemProbe />}
				</>
			);
		};
		const rootRoute = createRootRoute();
		const route = createRoute({
			getParentRoute: () => rootRoute,
			path: "/desktop/studio/$projectId",
			component: () => (
				<EditorProjectReplacementBoundary>
					<Scene />
				</EditorProjectReplacementBoundary>
			),
		});
		const router = createRouter({
			routeTree: rootRoute.addChildren([
				route,
			]),
			history: createMemoryHistory({
				initialEntries: [
					`/desktop/studio/${projectId}`,
				],
			}),
		});
		await router.load();
		const host = document.createElement("div");
		document.body.append(host);
		const root = createRoot(host);
		try {
			await act(async () =>
				root.render(
					<RegistryContext.Provider value={RendererAtomRegistry}>
						<TranslationTestProvider>
							<RouterProvider router={router} />
						</TranslationTestProvider>
					</RegistryContext.Provider>,
				),
			);
			await act(async () => controller.editFn());
			await act(async () => {
				await controller.saveFn().catch(() => undefined);
			});
			expect(writeFn).toHaveBeenCalledOnce();
			expect(controller.error).toBeDefined();
			await act(async () =>
				host.querySelector<HTMLButtonElement>(`[data-ui="${refreshMarker}"]`)!.click(),
			);
			if (kind === "item") {
				await vi.waitFor(() =>
					expect(host.textContent).toContain("Could not read project."),
				);
				expect(RendererAtomRegistry.get(projectAtom)?.revision).toBe(1);
				expect(logFn).toHaveBeenCalledWith(
					expect.objectContaining({
						message: "Editor refresh failed",
						body: expect.stringContaining("read-disk"),
					}),
				);
				await act(async () =>
					host
						.querySelector<HTMLButtonElement>('[data-ui="EditorConflictRefresh"]')!
						.click(),
				);
			}
			await vi.waitFor(() => expect(RendererAtomRegistry.get(projectAtom)?.revision).toBe(2));
			expect(controller.error).toBeUndefined();
			await act(async () => controller.editFn());
			await act(async () => {
				expect(await controller.saveFn()).toBe(true);
			});
			expect(writeFn).toHaveBeenLastCalledWith(
				expect.objectContaining({
					expectedRevision: 2,
				}),
			);
		} finally {
			await act(async () => root.unmount());
			releaseFn();
			host.remove();
			vi.unstubAllGlobals();
		}
	},
);

// Routed action admission is covered by the lifecycle suite; this fixture owns draft/settlement behavior.
vi.mock("~/authoring-shell/ui/useEditorFormNavigation", () => ({
	useEditorFormNavigation: () => ({
		canActFn: () => true,
	}),
}));

// This lower draft suite leaves UI Shell admission to the routed lifecycle proofs.
vi.mock("~/authoring-shell/ui/useEditorShellNavigation", () => ({
	useEditorShellNavigation: () => ({
		enabled: true,
		canNavigateFn: () => true,
	}),
}));
