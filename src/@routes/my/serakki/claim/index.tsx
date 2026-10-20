import { createFileRoute, lazyRouteComponent, redirect } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { MyCatalog } from "~/my/service/MyCatalog";

export const Route = createFileRoute("/my/serakki/claim/")({
	codeSplitGroupings: [],
	preload: false,
	beforeLoad: ({ context, abortController }) =>
		createClientOnlyFn(async () => {
			const grants = await context.rendererRuntime.runPromise(
				Effect.flatMap(MyCatalog, (catalog) => catalog.readEntitlementsFx),
				{
					signal: abortController.signal,
				},
			);
			if (grants.some(({ feature }) => feature === "serakki"))
				throw redirect({
					to: "/my/serakki/home",
					replace: true,
				});
		})(),
	head: () => ({
		meta: [
			{
				title: "Discover Serakki — Serakki Hub",
			},
		],
	}),
	component: lazyRouteComponent(
		createClientOnlyFn(() => import("~/my/ui/MySerakkiClaim")),
		"MySerakkiClaim",
	),
});
