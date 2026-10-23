import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, lazyRouteComponent, redirect, useRouter } from "@tanstack/react-router";
import { Effect, Exit } from "effect";
import { Suspense, useMemo, useState } from "react";
import { EntitlementError } from "~/entitlement/error/EntitlementError";
import { readHttpEntitlementsFx } from "~/entitlement/fx/readHttpEntitlementsFx";
import { MyCatalog } from "~/my/service/MyCatalog";
import { MyCheckoutSearchSchema } from "~/my/schema/MyCheckoutSearchSchema";
import { reconcileMyCheckoutReturnFx } from "~/my/fx/reconcileMyCheckoutReturnFx";
import { LoadingScreen } from "~/ui/ui/LoadingScreen";

export const Route = createFileRoute("/my/serakki/checkout")({
	codeSplitGroupings: [],
	preload: false,
	validateSearch: MyCheckoutSearchSchema,
	remountDeps: ({ search }) => search.checkout ?? "offer",
	beforeLoad: ({ context, abortController, search }) =>
		createClientOnlyFn(async () => {
			const exit = await context.rendererRuntime.runPromiseExit(
				Effect.gen(function* () {
					if (search.checkout === "cancelled")
						yield* reconcileMyCheckoutReturnFx("cancelled");
					return yield* readHttpEntitlementsFx(context.cloudAuth.fetchFn);
				}),
				{
					signal: abortController.signal,
				},
			);
			if (Exit.isFailure(exit)) throw exit.cause;
			if (exit.value.some(({ feature }) => feature === "serakki"))
				throw redirect({
					to:
						search.checkout === "complete"
							? "/my/serakki/claim/welcome"
							: "/my/serakki/home",
					replace: true,
				});
		})(),
	head: () => ({
		meta: [
			{
				title: "Checkout — Serakki",
			},
		],
	}),
	component: lazyRouteComponent(
		createClientOnlyFn(async () => {
			const { MySerakkiCheckout } = await import("~/my/ui/MySerakkiCheckout");
			return {
				default: function CheckoutPage() {
					const router = useRouter();
					const [visitKey] = useState(() => router.state.location.state.__TSR_key);
					const catalog = Route.useRouteContext().rendererRuntime.runSync(MyCatalog);
					const search = Route.useSearch();
					const onConfirmedFx = useMemo(
						() =>
							Effect.suspend(() =>
								router.state.location.state.__TSR_key !== visitKey
									? Effect.void
									: Effect.promise(() =>
											router.navigate({
												to: "/my/serakki/checkout",
												search: {
													checkout: "complete",
												},
												replace: true,
											}),
										).pipe(Effect.asVoid),
							),
						[
							router,
							visitKey,
						],
					);
					const onCompleteFx = useMemo(
						() =>
							Effect.gen(function* () {
								if (router.state.location.state.__TSR_key !== visitKey) return;
								const grants = yield* catalog.readEntitlementsFx;
								if (router.state.location.state.__TSR_key !== visitKey) return;
								if (!grants.some(({ feature }) => feature === "serakki"))
									return yield* Effect.fail(
										new EntitlementError({
											reason: "unavailable",
										}),
									);
								yield* Effect.promise(() =>
									router.navigate({
										to: "/my/serakki/claim/welcome",
										replace: true,
									}),
								);
							}),
						[
							router,
							visitKey,
							catalog,
						],
					);
					return (
						<Suspense fallback={<LoadingScreen delayMs={1_000} />}>
							<MySerakkiCheckout
								catalog={catalog}
								reconcile={search.checkout === "complete"}
								onCompleteFx={onCompleteFx}
								onConfirmedFx={onConfirmedFx}
							/>
						</Suspense>
					);
				},
			};
		}),
	),
});
