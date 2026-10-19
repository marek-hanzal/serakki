import { createFileRoute, redirect } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { lazy } from "react";
import { MyCatalog } from "~/my/service/MyCatalog";

const MySerakkiClaim = lazy(
	createClientOnlyFn(() =>
		import("~/my/ui/MySerakkiClaim").then((module) => ({
			default: module.MySerakkiClaim,
		})),
	),
);

export const Route = createFileRoute("/my/serakki/claim")({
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
					to: "/my/serakki/serapacks",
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
	component: createClientOnlyFn(() => <MySerakkiClaim />),
});
