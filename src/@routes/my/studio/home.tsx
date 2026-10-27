import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, lazyRouteComponent, redirect } from "@tanstack/react-router";
import { loadProjectCatalogFx } from "~/project-authoring/fx/loadProjectCatalogFx";
import { readHttpPendingPurchaseContractsFx } from "~/purchase-contract/fx/readHttpPendingPurchaseContractsFx";

export const Route = createFileRoute("/my/studio/home")({
	codeSplitGroupings: [],
	preload: false,
	beforeLoad: ({ context, abortController }) =>
		createClientOnlyFn(async () => {
			const notices = await context.rendererRuntime.runPromise(
				readHttpPendingPurchaseContractsFx(context.cloudAuth.fetchFn),
				{
					signal: abortController.signal,
				},
			);
			if (notices.length > 0)
				throw redirect({
					to: "/my/serakki/claim/welcome",
					replace: true,
				});
		})(),
	head: () => ({
		meta: [
			{
				title: "Studio — Serakki",
			},
		],
	}),
	loader: ({ context, abortController }) =>
		context.rendererRuntime.runPromise(loadProjectCatalogFx(), {
			signal: abortController.signal,
		}),
	component: lazyRouteComponent(
		createClientOnlyFn(() => import("~/my/ui/MyStudioHome")),
		"MyStudioHome",
	),
});
