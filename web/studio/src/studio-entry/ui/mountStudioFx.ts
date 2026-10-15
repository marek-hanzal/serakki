import { createHashHistory } from "@tanstack/react-router";
import { Effect } from "effect";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { mountEditorFx } from "~/editor-entry/ui/mountEditorFx";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { createStudioHostFx } from "../fx/createStudioHostFx";

/** Resolves only the initial destination; canonical Editor routes own every later project/workspace change. */
export const mountStudioFx = Effect.fn("mountStudioFx")(function* (
	element: HTMLElement,
	myUrl: string,
	fetchFn: typeof fetch,
) {
	const translator = yield* createStudioHostFx(fetchFn);
	const url = new URL(window.location.href);
	if (url.hash === "" || url.hash === "#" || url.hash === "#/") {
		const queryId = url.searchParams.get("projectId");
		let projectId: string;
		if (queryId === null) {
			const projects = yield* Effect.tryPromise({
				try: (signal) =>
					RendererRuntime.runPromise(
						Effect.flatMap(
							ProjectRepository,
							(repository) => repository.listProjectsFx,
						),
						{
							signal,
						},
					),
				catch: (cause) => cause,
			});
			const candidate = projects.find((entry) => entry.type === "valid");
			if (candidate?.type !== "valid")
				return yield* Effect.fail(
					new Error(
						"No project is available. Create a project in My to open the Studio.",
					),
				);
			projectId = candidate.project.projectId;
		} else {
			projectId = yield* Effect.fromResult(decodeRouteIdFn(queryId)).pipe(
				Effect.mapError((message) => new Error(message)),
			);
		}
		url.searchParams.delete("projectId");
		url.hash = `/editor/${encodeURIComponent(encodeRouteIdFn(projectId))}/editor/items/list`;
		yield* Effect.sync(() => window.history.replaceState(window.history.state, "", url));
	}
	const history = yield* Effect.acquireRelease(
		Effect.sync(() => createHashHistory()),
		(history) => Effect.sync(() => history.destroy()),
	);
	return yield* mountEditorFx({
		element,
		history,
		translator,
		navigation: {
			leaveFn: async () => window.location.assign(myUrl),
		},
	});
});
