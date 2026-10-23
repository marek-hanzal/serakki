import { createFileRoute, lazyRouteComponent, redirect, useRouter } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { useCallback, useState } from "react";
import { Effect, Exit, Option } from "effect";
import { MyCatalog } from "~/my/service/MyCatalog";
import { readProductRouteAdmissionFx } from "~/my/fx/readProductRouteAdmissionFx";

// @PLAYTEST The zero-cost invitation stays inline; nonzero authored offers enter the dedicated Checkout page.
export const Route = createFileRoute("/my/serakki/claim/")({
	codeSplitGroupings: [],
	preload: false,
	beforeLoad: ({ context, abortController }) =>
		createClientOnlyFn(async () => {
			const exit = await Effect.runPromiseExit(
				readProductRouteAdmissionFx("serakki", context.cloudAuth.fetchFn),
				{
					signal: abortController.signal,
				},
			);
			if (Exit.isFailure(exit)) throw exit.cause;
			if (Option.isSome(exit.value))
				throw redirect({
					to: "/my/serakki/home",
					replace: true,
				});
		})(),
	head: () => ({
		meta: [
			{
				title: "Claim — Serakki",
			},
		],
	}),
	component: lazyRouteComponent(
		createClientOnlyFn(async () => {
			const { MySerakkiClaim } = await import("~/my/ui/MySerakkiClaim");
			return {
				default: function ClaimPage() {
					const router = useRouter();
					const [visitKey] = useState(() => router.state.location.state.__TSR_key);
					const navigateFn = Route.useNavigate();
					const onClaimedFn = useCallback(() => {
						// Parsed locations are disposable; native Back restores this exact history entry.
						if (router.state.location.state.__TSR_key !== visitKey) return;
						void navigateFn({
							to: "/my/serakki/claim/welcome",
							replace: true,
						});
					}, [
						navigateFn,
						router,
						visitKey,
					]);
					return (
						<MySerakkiClaim
							catalog={Route.useRouteContext().rendererRuntime.runSync(MyCatalog)}
							onClaimedFn={onClaimedFn}
						/>
					);
				},
			};
		}),
	),
});
