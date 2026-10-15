import { RegistryContext } from "@effect/atom-react";
import { createRoute, createRouter, redirect } from "@tanstack/react-router";
import { HostedAccountRouter } from "~/account-navigation/config/HostedAccountRouter";
import { Effect } from "effect";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createEditorBranchFx } from "~/editor-entry/ui/createEditorBranchFx";
import { createEditorRouteSessionFx } from "~/editor-entry/ui/createEditorRouteSessionFx";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { TranslationContext } from "~/translation/ui/TranslationContext";
import { Route, StudioPending } from "./StudioDocument";
import { createStudioHostFx } from "../fx/createStudioHostFx";

/** Builds Start's sole client router after auth; canonical tools retain exact desktop route identities. */
export const createStudioRouterFx = Effect.fn("createStudioRouterFx")(function* ({
	fetchFn,
	myUrl,
}: {
	readonly fetchFn: typeof fetch;
	readonly myUrl: string;
}) {
	const translator = yield* createStudioHostFx(fetchFn);
	const context = {
		rendererRuntime: RendererRuntime,
	};
	const entryRoute = createRoute({
		getParentRoute: () => Route,
		path: "/",
		beforeLoad: async ({ context, abortController }) => {
			const execution = context.rendererRuntime;
			if (execution === undefined) throw new Error("Studio route has no admitted runtime.");
			const projects = await execution.runPromise(
				Effect.flatMap(ProjectRepository, (repository) => repository.listProjectsFx),
				{
					signal: abortController.signal,
				},
			);
			const candidate = projects.find((entry) => entry.type === "valid");
			if (candidate?.type !== "valid")
				throw new Error(
					"No project is available. Create a project in My to open the Studio.",
				);

			throw redirect({
				to: "/editor/$projectId/editor/items/list",
				params: {
					projectId: candidate.project.projectId,
				},
				search: {},
				replace: true,
			});
		},
	});
	const navigation = {
		leaveFn: async () =>
			window.location.assign(
				new URL(
					HostedAccountRouter.buildLocation({
						to: "/",
					}).href,
					myUrl,
				).href,
			),
	};
	const { editorRoute, projectRoute } = yield* createEditorBranchFx(Route, navigation);
	const router = createRouter({
		routeTree: Route.addChildren([
			entryRoute,
			editorRoute,
		]),
		context,
		trailingSlash: "always",
		defaultPreload: false,
		defaultPendingComponent: StudioPending,
		Wrap: ({ children }) => (
			<TranslationContext.Provider value={translator}>
				<RegistryContext.Provider value={RendererAtomRegistry}>
					{children}
				</RegistryContext.Provider>
			</TranslationContext.Provider>
		),
	});
	yield* createEditorRouteSessionFx({
		context,
		router,
		projectRoute,
	});
	return router;
});
