import { createRouter, type AnyRouter } from "@tanstack/react-router";
import { Effect } from "effect";
import { routeTree } from "./_route";
import { EditorPending } from "./ui/EditorDocument";

let selectedRouter: AnyRouter | undefined;

/** Start reads the exact router acquired by this physical document's client Scope. */
export const selectEditorDemoRouterFx = (router: AnyRouter) =>
	Effect.sync(() => {
		if (selectedRouter !== undefined)
			throw new Error("Editor demo router is already selected.");
		selectedRouter = router;
	});

export function getRouter() {
	if (import.meta.env.SSR)
		return createRouter({
			routeTree,
			basepath: "/editor-demo/",
			defaultPendingComponent: EditorPending,
		});
	if (selectedRouter === undefined) throw new Error("Editor demo router has not been selected.");
	return selectedRouter;
}
