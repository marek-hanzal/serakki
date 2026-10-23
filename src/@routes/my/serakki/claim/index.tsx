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
					const [visit] = useState(() => router.state.location);
					const navigateFn = Route.useNavigate();
					const onClaimedFn = useCallback(() => {
						// Accepted departure retires this visit's navigation before its retained checkout unmounts.
						if (router.state.location !== visit) return;
						void navigateFn({
							to: "/my/serakki/claim/welcome",
							replace: true,
						});
					}, [
						navigateFn,
						router,
						visit,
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
