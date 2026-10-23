import { createFileRoute, lazyRouteComponent, redirect, useRouter } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { useCallback, useState } from "react";
import { Effect, Exit, Option } from "effect";
import { MyCatalog } from "~/my/service/MyCatalog";
import { readProductRouteAdmissionFx } from "~/my/fx/readProductRouteAdmissionFx";

export const Route = createFileRoute("/my/mini/claim/")({
	codeSplitGroupings: [],
	preload: false,
	beforeLoad: ({ context, abortController }) =>
		createClientOnlyFn(async () => {
			const exit = await Effect.runPromiseExit(
				readProductRouteAdmissionFx("mini", context.cloudAuth.fetchFn),
				{
					signal: abortController.signal,
				},
			);
			if (Exit.isFailure(exit)) throw exit.cause;
			if (Option.isSome(exit.value))
				throw redirect({
					to: "/my/mini/claim/welcome",
					replace: true,
				});
		})(),
	head: () => ({
		meta: [
			{
				title: "Claim — Serakki Mini",
			},
		],
	}),
	component: lazyRouteComponent(
		createClientOnlyFn(async () => {
			const { MyMiniClaim } = await import("~/my/ui/MyMiniClaim");
			return {
				default: function ClaimPage() {
					const router = useRouter();
					const [visitKey] = useState(() => router.state.location.state.__TSR_key);
					const navigateFn = Route.useNavigate();
					const onClaimedFn = useCallback(() => {
						// Parsed locations are disposable; native Back restores this exact history entry.
						if (router.state.location.state.__TSR_key !== visitKey) return;
						void navigateFn({
							to: "/my/mini/claim/welcome",
							replace: true,
						});
					}, [
						navigateFn,
						router,
						visitKey,
					]);
					return (
						<MyMiniClaim
							catalog={Route.useRouteContext().rendererRuntime.runSync(MyCatalog)}
							onClaimedFn={onClaimedFn}
						/>
					);
				},
			};
		}),
	),
});
