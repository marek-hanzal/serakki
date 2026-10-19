import { createFileRoute, redirect } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { lazy } from "react";
import { Effect } from "effect";
import { MyCatalog } from "~/my/service/MyCatalog";

const MyMiniSerapacks = lazy(
	createClientOnlyFn(() =>
		import("~/my/ui/MyMiniSerapacks").then((module) => ({
			default: module.MyMiniSerapacks,
		})),
	),
);

export const Route = createFileRoute("/my/mini/serapacks")({
	preload: false,
	head: () => ({
		meta: [
			{
				title: "Serapacks — Serakki Mini",
			},
		],
	}),
	beforeLoad: ({ context, abortController }) =>
		createClientOnlyFn(async () => {
			const grants = await context.rendererRuntime.runPromise(
				Effect.flatMap(MyCatalog, (catalog) => catalog.readEntitlementsFx),
				{
					signal: abortController.signal,
				},
			);
			// Only missing runtime access selects Claim; failed or interrupted reads never do.
			if (!grants.some(({ feature }) => feature === "mini"))
				throw redirect({
					to: "/my/mini/claim",
					replace: true,
				});
		})(),
	component: createClientOnlyFn(() => <MyMiniSerapacks />),
});
