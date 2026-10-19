import { createFileRoute, redirect } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { lazy } from "react";
import { MyCatalog } from "~/my/service/MyCatalog";

const MySerakkiSerapacks = lazy(
	createClientOnlyFn(() =>
		import("~/my/ui/MySerakkiSerapacks").then((module) => ({
			default: module.MySerakkiSerapacks,
		})),
	),
);

export const Route = createFileRoute("/my/serakki/serapacks")({
	preload: false,
	beforeLoad: ({ context, abortController }) =>
		createClientOnlyFn(async () => {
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
		})(),
	head: () => ({
		meta: [
			{
				title: "Serapacks — Serakki",
			},
		],
	}),
	component: createClientOnlyFn(() => <MySerakkiSerapacks />),
});
