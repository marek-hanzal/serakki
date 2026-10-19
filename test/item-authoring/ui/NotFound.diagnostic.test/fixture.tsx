import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
	useParams,
} from "@tanstack/react-router";
import { Effect } from "effect";
import { act, createContext, useContext } from "react";
import { createRoot } from "react-dom/client";
import { vi } from "vitest";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { NotFound } from "~/item-authoring/ui/NotFound";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

const records = vi.hoisted((): Array<DiagnosticRecordSchema.Type> => []);
vi.mock("~/application-runtime/service/RendererRuntime", () => ({
	RendererRuntime: {
		runSync: (effect: Effect.Effect<void, never, ApplicationDiagnostics>) =>
			Effect.runSync(
				effect.pipe(
					Effect.provideService(ApplicationDiagnostics, {
						writeApplicationLogFx: () => Effect.void,
						writeDiagnosticRecordFx: (record) =>
							Effect.sync(() => {
								records.push(record);
							}),
					}),
				),
			),
	},
}));
const Publications = createContext<ReadonlyMap<string, ProjectPayloadSchema.Type>>(new Map());
vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => {
		const { projectId } = useParams({
			strict: false,
		});
		const project = useContext(Publications).get(projectId ?? "");
		if (project === undefined) throw new Error("Missing observed project.");
		return project;
	},
}));
// This suite owns diagnostic tuple wiring; navigation admission is covered by its own public suites.
vi.mock("~/authoring-shell/ui/EditorHistoryBackButton", () => ({
	EditorHistoryBackButton: () => null,
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const cleanups: Array<() => Promise<void>> = [];
export const cleanupFn = async () => {
	for (const closeFn of cleanups.splice(0)) await closeFn();
	records.length = 0;
};
export const firstPath = "/desktop/studio/not-found-a/editor/items/missing-a/detail/identity";
export const secondPath = "/desktop/studio/not-found-b/editor/items/missing-b/detail/identity";
export const mountFn = async (destinationLoaderFn?: () => Promise<void>) => {
	const config = prepareGameConfigFn(editorTestPayload.config);
	const project: ProjectPayloadSchema.Type = {
		projectId: "not-found-a",
		title: "Diagnostic",
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 1,
		revision: 1,
		config,
		resources: [],
	};
	let publications: ReadonlyMap<string, ProjectPayloadSchema.Type> = new Map([
		[
			project.projectId,
			project,
		],
		[
			"not-found-b",
			{
				...project,
				projectId: "not-found-b",
				revision: 2,
			},
		],
	]);
	const rootRoute = createRootRoute();
	const itemRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/studio/$projectId/editor/items/$itemUid/detail/$sectionId",
		loader: ({ params }) =>
			params.projectId === "not-found-b" ? destinationLoaderFn?.() : undefined,
		component: () => {
			const { itemUid } = itemRoute.useParams();
			return <NotFound uid={itemUid} />;
		},
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			itemRoute,
		]),
		history: createMemoryHistory({
			initialEntries: [
				firstPath,
			],
		}),
		defaultPendingMs: 60000,
	});
	await router.load();
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	const renderFn = () =>
		act(async () =>
			root.render(
				<Publications value={publications}>
					<TranslationTestProvider>
						<RouterProvider router={router} />
					</TranslationTestProvider>
				</Publications>,
			),
		);
	await renderFn();
	cleanups.push(async () => {
		await act(async () => root.unmount());
		host.remove();
	});
	return {
		router,
		records,
		project,
		replaceFn: async (fresh: ProjectPayloadSchema.Type) => {
			publications = new Map(publications).set(fresh.projectId, fresh);
			await renderFn();
		},
	};
};
