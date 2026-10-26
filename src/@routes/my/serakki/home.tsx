import { Effect, Exit, Option } from "effect";
import { createFileRoute, lazyRouteComponent, redirect } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { Suspense } from "react";
import { MyCatalog } from "~/my/service/MyCatalog";
import { MyCheckoutSearchSchema } from "~/my/schema/MyCheckoutSearchSchema";
import { reconcileMyCheckoutReturnFx } from "~/my/fx/reconcileMyCheckoutReturnFx";
import { readProductRouteAdmissionFx } from "~/my/fx/readProductRouteAdmissionFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { LoadingScreen } from "~/ui/ui/LoadingScreen";
import { readHttpPendingPurchaseContractsFx } from "~/purchase-contract/fx/readHttpPendingPurchaseContractsFx";

export const Route = createFileRoute("/my/serakki/home")({
	codeSplitGroupings: [],
	preload: false,
	validateSearch: MyCheckoutSearchSchema,
	beforeLoad: (input) =>
		createClientOnlyFn(async () => {
			if (input.search.checkout === "complete")
				throw redirect({
					to: "/my/serakki/checkout",
					search: {
						checkout: "complete",
					},
					replace: true,
				});
			const exit = await input.context.rendererRuntime.runPromiseExit(
				reconcileMyCheckoutReturnFx(input.search.checkout).pipe(
					Effect.andThen(
						readProductRouteAdmissionFx("serakki", input.context.cloudAuth.fetchFn),
					),
				),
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
			const notices = await input.context.rendererRuntime.runPromise(
				readHttpPendingPurchaseContractsFx(input.context.cloudAuth.fetchFn),
				{
					signal: input.abortController.signal,
				},
			);
			if (notices.length > 0)
				throw redirect({
					to: "/my/serakki/claim/welcome",
					replace: true,
				});
			await Effect.runPromise(input.context.cloudPreferencesFx, {
				signal: input.abortController.signal,
			});
			return exit.value.value;
		})(),
	head: () => ({
		meta: [
			{
				title: "Home — Serakki",
			},
		],
	}),
	component: lazyRouteComponent(
		createClientOnlyFn(async () => {
			const { MySerakkiHome } = await import("~/my/ui/MySerakkiHome");
			return {
				default: () => (
					<Suspense fallback={<LoadingScreen delayMs={1_000} />}>
						<MySerakkiHome catalog={RendererRuntime.runSync(MyCatalog)} />
					</Suspense>
				),
			};
		}),
	),
});
