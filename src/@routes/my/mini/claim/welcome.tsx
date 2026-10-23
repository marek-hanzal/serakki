import { Effect, Exit, Option } from "effect";
import { createFileRoute, lazyRouteComponent, redirect } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { readProductRouteAdmissionFx } from "~/my/fx/readProductRouteAdmissionFx";
import { readHttpPurchaseContractsFx } from "~/purchase-contract/fx/readHttpPurchaseContractsFx";

export const Route = createFileRoute("/my/mini/claim/welcome")({
	codeSplitGroupings: [],
	preload: false,
	head: () => ({
		meta: [
			{
				title: "Welcome — Serakki Mini",
			},
		],
	}),
	beforeLoad: (input) =>
		createClientOnlyFn(async () => {
			const exit = await input.context.rendererRuntime.runPromiseExit(
				readProductRouteAdmissionFx("mini", input.context.cloudAuth.fetchFn),
				{
					signal: input.abortController.signal,
				},
			);
			if (Exit.isFailure(exit)) throw exit.cause;
			if (Option.isNone(exit.value))
				throw redirect({
					to: "/my/mini/claim",
					replace: true,
				});
			return exit.value.value;
		})(),
	loader: ({ context, abortController }) =>
		createClientOnlyFn(() =>
			context.rendererRuntime.runPromise(
				readHttpPurchaseContractsFx.pipe(
					Effect.map((contracts) =>
						contracts.filter(({ license }) => license === "serakki-mini"),
					),
				),
				{
					signal: abortController.signal,
				},
			),
		)(),
	component: lazyRouteComponent(
		createClientOnlyFn(async () => {
			const { MyGameWelcome } = await import("~/my/ui/MyGameWelcome");
			return {
				default: function MiniWelcomePage() {
					const contracts = Route.useLoaderData();
					return (
						<MyGameWelcome
							edition="mini"
							contracts={contracts}
						/>
					);
				},
			};
		}),
	),
});
