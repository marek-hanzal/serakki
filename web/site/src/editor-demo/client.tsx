import { StartClient } from "@tanstack/react-start/client";
import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import { Effect } from "effect";
import { hydrateRoot } from "react-dom/client";
import { mountBrowserDocumentFx } from "~/application-runtime/fx/mountBrowserDocumentFx";
import { selectEditorDemoRouterFx } from "./router";
import { routeTree } from "./_route";
import { EditorDemoFailureContext } from "./ui/EditorDocument";

void Effect.runPromise(
	mountBrowserDocumentFx(
		Effect.gen(function* () {
			const { createBrowserEditorRouterFx } = yield* Effect.tryPromise(
				() => import("./ui/createBrowserEditorRouterFx"),
			);
			const router = yield* createBrowserEditorRouterFx({
				reloadFn: () => window.location.reload(),
			});
			yield* selectEditorDemoRouterFx(router);
			yield* Effect.acquireRelease(
				Effect.sync(() => hydrateRoot(document, <StartClient />)),
				(root) => Effect.sync(() => root.unmount()),
			);
		}),
	),
).catch((cause) => {
	console.error("Editor demo failed to start.", cause);
	// Failed acquisition has already settled before a lightweight Start view projects the error.
	void Effect.runPromise(
		mountBrowserDocumentFx(
			Effect.gen(function* () {
				yield* selectEditorDemoRouterFx(
					createRouter({
						routeTree,
						history: createMemoryHistory({
							initialEntries: [
								"/editor-demo/",
							],
						}),
						basepath: "/editor-demo/",
						trailingSlash: "always",
					}),
				);
				const failure = {
					error: cause,
					reloadFn: () => window.location.reload(),
				};
				yield* Effect.acquireRelease(
					Effect.sync(() =>
						hydrateRoot(
							document,
							<EditorDemoFailureContext.Provider value={failure}>
								<StartClient />
							</EditorDemoFailureContext.Provider>,
						),
					),
					(root) => Effect.sync(() => root.unmount()),
				);
			}),
		),
	).catch((error) => console.error("Editor demo failure view could not mount.", error));
});
