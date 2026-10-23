import { Effect, Exit, Option } from "effect";
import { createFileRoute, lazyRouteComponent, redirect } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { readProductRouteAdmissionFx } from "~/my/fx/readProductRouteAdmissionFx";
import { readHttpPurchaseContractsFx } from "~/purchase-contract/fx/readHttpPurchaseContractsFx";
import { readHttpPendingPurchaseContractsFx } from "~/purchase-contract/fx/readHttpPendingPurchaseContractsFx";

export const Route = createFileRoute("/my/serakki/claim/welcome")({
	codeSplitGroupings: [],
	preload: false,
	head: () => ({
		meta: [
			{
				title: "Welcome — Serakki",
			},
		],
	}),
	beforeLoad: (input) =>
		createClientOnlyFn(async () => {
			const exit = await input.context.rendererRuntime.runPromiseExit(
				readProductRouteAdmissionFx("serakki", input.context.cloudAuth.fetchFn),
				{
					signal: input.abortController.signal,
				},
			);
			if (Exit.isFailure(exit)) throw exit.cause;
			if (Option.isNone(exit.value))
				throw redirect({
					to: "/my/serakki/claim",
					replace: true,
				});
			return exit.value.value;
		})(),
	loader: ({ context, abortController }) =>
		createClientOnlyFn(() =>
			context.rendererRuntime.runPromise(
				Effect.gen(function* () {
					const contracts = yield* readHttpPurchaseContractsFx;
					const notices = yield* readHttpPendingPurchaseContractsFx(
						context.cloudAuth.fetchFn,
					);
					return {
						contracts: [
							...notices,
							...contracts.filter(
								({ id, license }) =>
									license === "serakki" &&
									!notices.some((notice) => notice.id === id),
							),
						],
						notices,
					};
				}),
				{
					signal: abortController.signal,
				},
			),
		)(),
	component: lazyRouteComponent(
		createClientOnlyFn(async () => {
			const { MyGameWelcome } = await import("~/my/ui/MyGameWelcome");
			return {
				default: function SerakkiWelcomePage() {
					const { contracts, notices } = Route.useLoaderData();
					return (
						<MyGameWelcome
							edition="serakki"
							contracts={contracts}
							notices={notices}
						/>
					);
				},
			};
		}),
	),
});
