import { createFileRoute } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { lazy } from "react";
import { Effect } from "effect";
import { MyCatalog } from "~/my/service/MyCatalog";

const MyGames = lazy(
	createClientOnlyFn(() =>
		import("~/my/ui/MyGames").then((module) => ({
			default: module.MyGames,
		})),
	),
);

export const Route = createFileRoute("/my/games")({
	head: () => ({
		meta: [
			{
				title: "My Games — Serakki Hub",
			},
		],
	}),
	preload: false,
	loader: ({ context, abortController }) =>
		createClientOnlyFn(() =>
			context.rendererRuntime.runPromise(
				Effect.flatMap(MyCatalog, (catalog) => catalog.readEntitlementsFx).pipe(
					Effect.map((grants) => grants.some(({ feature }) => feature === "mini")),
				),
				{
					signal: abortController.signal,
				},
			),
		)(),
	component: createClientOnlyFn(() => <MyGames hasMini={Route.useLoaderData()} />),
});
