import { createFileRoute } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { lazy } from "react";
import { readMyGameAccessFx } from "~/my/fx/readMyGameAccessFx";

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
			context.rendererRuntime.runPromise(readMyGameAccessFx, {
				signal: abortController.signal,
			}),
		)(),
	component: createClientOnlyFn(() => {
		const { hasMini, hasSerakki } = Route.useLoaderData();
		return (
			<MyGames
				hasMini={hasMini}
				hasSerakki={hasSerakki}
			/>
		);
	}),
});
