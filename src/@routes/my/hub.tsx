import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { readMyGameAccessFx } from "~/my/fx/readMyGameAccessFx";

export const Route = createFileRoute("/my/hub")({
	codeSplitGroupings: [],
	head: () => ({
		meta: [
			{
				title: "Serakki Hub",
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
	component: lazyRouteComponent(
		createClientOnlyFn(async () => {
			const { MyGames } = await import("~/my/ui/MyGames");
			return {
				default: () => {
					const { hasMini, hasSerakki, hasStudio } = Route.useLoaderData();
					return (
						<MyGames
							hasMini={hasMini}
							hasSerakki={hasSerakki}
							hasStudio={hasStudio}
						/>
					);
				},
			};
		}),
	),
});
