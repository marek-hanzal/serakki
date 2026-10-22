import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { readMyGameAccessFx } from "~/my/fx/readMyGameAccessFx";
import { readHttpPurchaseContractsFx } from "~/purchase-contract/fx/readHttpPurchaseContractsFx";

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
			context.rendererRuntime.runPromise(
				Effect.all(
					{
						access: readMyGameAccessFx,
						contracts: readHttpPurchaseContractsFx,
					},
					{
						concurrency: "unbounded",
					},
				),
				{
					signal: abortController.signal,
				},
			),
		)(),
	component: lazyRouteComponent(
		createClientOnlyFn(async () => {
			const { MyProfile } = await import("~/my/ui/MyProfile");
			return {
				default: function ProfilePage() {
					const {
						access: { hasMini, hasSerakki, hasStudio },
						contracts,
					} = Route.useLoaderData();
					return (
						<MyProfile
							hasMini={hasMini}
							hasSerakki={hasSerakki}
							hasStudio={hasStudio}
							contracts={contracts}
						/>
					);
				},
			};
		}),
	),
});
