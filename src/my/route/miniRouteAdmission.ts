import { redirect } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { Effect } from "effect";
import type { RootContext } from "~/application-shell/context/RootContext";
import { MyCatalog } from "../service/MyCatalog";

/** Mini pages borrow the admitted account projection and the exact navigation's cancellation. */
export const miniRouteAdmission = {
	beforeLoad: createClientOnlyFn(
		async ({
			context,
			abortController,
		}: {
			readonly context: Pick<RootContext, "rendererRuntime">;
			readonly abortController: AbortController;
		}) => {
			const grants = await context.rendererRuntime.runPromise(
				Effect.flatMap(MyCatalog, (catalog) => catalog.readEntitlementsFx),
				{
					signal: abortController.signal,
				},
			);
			// Failed or interrupted reads never become evidence of missing runtime access.
			if (!grants.some(({ feature }) => feature === "mini"))
				throw redirect({
					to: "/my/mini/claim",
					replace: true,
				});
			return {
				entitlements: grants,
			};
		},
	),
};
