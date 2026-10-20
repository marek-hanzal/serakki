import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { readMyGameAccessFx } from "~/my/fx/readMyGameAccessFx";

export const Route = createFileRoute("/my/profile")({
	codeSplitGroupings: [],
	preload: false,
	head: () => ({
		meta: [
			{
				title: "Profile — Serakki Hub",
			},
		],
	}),
	loader: ({ context, abortController }) =>
		createClientOnlyFn(() =>
			context.rendererRuntime.runPromise(readMyGameAccessFx, {
				signal: abortController.signal,
			}),
		)(),
	component: lazyRouteComponent(
		createClientOnlyFn(async () => {
			const { MyProfile } = await import("~/my/ui/MyProfile");
			return {
				default: function ProfilePage() {
					const { hasMini, hasSerakki, hasStudio } = Route.useLoaderData();
					return (
						<MyProfile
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
