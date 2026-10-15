import { createRouter, type AnyRouter } from "@tanstack/react-router";
import { Effect } from "effect";
import { StudioPending } from "./studio-entry/ui/StudioDocument";
import { routeTree } from "./_route";

let selectedRouter: AnyRouter | undefined;

/** Start borrows the exact router admitted by this document's client bootstrap. */
export const selectStudioRouterFx = (router: AnyRouter) =>
	Effect.acquireRelease(
		Effect.sync(() => {
			selectedRouter = router;
		}),
		() =>
			Effect.sync(() => {
				selectedRouter = undefined;
			}),
	);

export function getRouter() {
	if (import.meta.env.SSR)
		return createRouter({
			routeTree,
			context: {},
			defaultPendingComponent: StudioPending,
		});
	if (selectedRouter === undefined)
		throw new Error("Studio client router has not been admitted.");
	return selectedRouter;
}
