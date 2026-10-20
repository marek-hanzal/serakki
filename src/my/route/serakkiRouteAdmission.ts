import { redirect } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { Effect } from "effect";
import type { RootContext } from "~/application-shell/context/RootContext";
import { MyCatalog } from "../service/MyCatalog";

/** Serakki pages borrow the account projection without acquiring packs or product runtimes. */
export const serakkiRouteAdmission = {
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
			if (!grants.some(({ feature }) => feature === "serakki"))
				throw redirect({
					to: "/my/serakki/claim",
					replace: true,
				});
			return {
				entitlements: grants,
			};
		},
	),
};
