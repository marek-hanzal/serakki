import { RegistryContext } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
	useParams,
	useSearch,
} from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { vi } from "vitest";

import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { EditorHostNavigationProvider } from "~/authoring-shell/ui/EditorHostNavigationProvider";
import { EditorShell } from "~/authoring-shell/ui/EditorShell";
import { releaseCurrentEditorBoardGameFx } from "~/editor-board/fx/releaseCurrentEditorBoardGameFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { EditorVisualDetail } from "~/resource-authoring/ui/EditorVisualDetail";
import {
	editorTestPayload,
	editorTestResources,
} from "~test/project-authoring/support/editorTestPayload";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

const Detail = ({ type }: { readonly type: "artwork" | "image" }) => {
	const { resourceUid } = useParams({
		strict: false,
	});
	const search = useSearch({
		strict: false,
	});
	if (resourceUid === undefined) throw new Error("Missing resource identity.");
	return (
		<EditorVisualDetail
			type={type}
			resourceUid={resourceUid}
			filter={
				search.filter === "unused" || search.filter === "with-note" ? search.filter : "all"
			}
			query={search.query ?? ""}
			help={{
				title: "Overview",
				content: "Visual shortcut fixture.",
			}}
		>
			<Outlet />
		</EditorVisualDetail>
	);
};

export const createFixtureFn = async ({
	initialPath,
	usageLoaderFn,
	outsideLoaderFn,
}: {
	readonly initialPath: string;
	readonly usageLoaderFn?: () => Promise<void>;
	readonly outsideLoaderFn?: () => Promise<void>;
}) => {
	const project = {
		projectId: "visual-a",
		title: "Visual",
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 1,
		revision: 1,
		config: prepareGameConfigFn(editorTestPayload.config),
		resources: [
			...editorTestResources,
			...(
				[
					"artwork",
					"image",
				] as const
			).flatMap((type) =>
				[
					"resource-a",
					"resource-b",
				].map((uid) => ({
					uid: `${type}-${uid}`,
					title: uid,
					type,
					size: 1,
					version: "1",
				})),
			),
		],
	};
	const releases = [
		"visual-a",
		"visual-b",
	].map((projectId) => {
		const atom = EditorProjectAtom(projectId);
		const releaseFn = RendererAtomRegistry.mount(atom);
		RendererAtomRegistry.set(atom, {
			replacement: {
				...project,
				projectId,
			},
		});
		return releaseFn;
	});
	const awaitIdleFn = vi.fn(async () => ({
		type: "success" as const,
		value: undefined,
	}));
	const refreshProjectFn = vi.fn(async () => ({
		type: "success" as const,
		value: serializeProjectFn({
			...project,
			revision: 2,
		}),
	}));
	vi.stubGlobal("serakki", {
		lifecycle: {
			readTickTimeFn: async () => performance.now(),
		},
		editor: {
			awaitIdleFn,
			refreshProjectFn,
		},
	});
	const leaveFn = vi.fn(async () => undefined);
	const rootRoute = createRootRoute();
	const editor = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/studio/$projectId",
		component: () => (
			<EditorShell>
				<Outlet />
			</EditorShell>
		),
	});
	const visualRoutes = (
		[
			"artwork",
			"images",
		] as const
	).map((segment) => {
		const detail = createRoute({
			getParentRoute: () => editor,
			path: `${segment}/$resourceUid/detail`,
			component: () => <Detail type={segment === "artwork" ? "artwork" : "image"} />,
			validateSearch: (search) => ({
				filter:
					search.filter === "unused" || search.filter === "with-note"
						? search.filter
						: "all",
				query: typeof search.query === "string" ? search.query : "",
			}),
		});
		return detail.addChildren(
			[
				"overview",
				"usage",
				"notes",
				"delete",
			].map((path) =>
				createRoute({
					getParentRoute: () => detail,
					path,
					component: () =>
						path === "notes" ? <textarea defaultValue="Notes draft" /> : null,
					loader: () => (path === "usage" ? usageLoaderFn?.() : undefined),
				}),
			),
		);
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			editor.addChildren(visualRoutes),
			createRoute({
				getParentRoute: () => rootRoute,
				path: "/outside",
				component: () => null,
				loader: outsideLoaderFn,
			}),
		]),
		history: createMemoryHistory({
			initialEntries: [
				initialPath,
			],
		}),
		defaultPendingMs: 60000,
	});
	await router.load();
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	await act(async () =>
		root.render(
			<RegistryContext.Provider value={RendererAtomRegistry}>
				<TranslationTestProvider>
					<EditorHostNavigationProvider
						value={{
							leaveFn,
						}}
					>
						<RouterProvider router={router} />
					</EditorHostNavigationProvider>
				</TranslationTestProvider>
			</RegistryContext.Provider>,
		),
	);
	const buttonFn = (dataUi: string) => {
		const button = host.querySelector<HTMLButtonElement>(`[data-ui="${dataUi}"]`);
		if (button === null) throw new Error(`Missing ${dataUi}.`);
		return button;
	};
	return {
		host,
		router,
		awaitIdleFn,
		refreshProjectFn,
		leaveFn,
		admission: RendererRuntime.runSync(ProjectWriteAdmission),
		exitFn: () => buttonFn("EditorExit").click(),
		refreshFn: () => buttonFn("EditorProjectRefresh").click(),
		isPendingFn: () => buttonFn("EditorExit").disabled,
		navigateFn: (href: string) =>
			act(async () => {
				await router.navigate({
					href,
				});
			}),
		removeResourceFn: (uid: string) =>
			act(async () => {
				RendererAtomRegistry.set(EditorProjectAtom(project.projectId), {
					replacement: {
						...project,
						resources: project.resources.filter((entry) => entry.uid !== uid),
					},
				});
			}),
		closeFn: async () => {
			await act(async () => root.unmount());
			await RendererRuntime.runPromise(releaseCurrentEditorBoardGameFx);
			for (const releaseFn of releases) releaseFn();
			host.remove();
			vi.unstubAllGlobals();
		},
	};
};
