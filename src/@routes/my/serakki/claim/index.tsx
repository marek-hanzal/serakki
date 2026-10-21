import { createFileRoute, lazyRouteComponent, redirect, useRouter } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { useCallback, useState } from "react";
import { Effect } from "effect";
import { MyCatalog } from "~/my/service/MyCatalog";

// @PLAYTEST Replace the free Serakki invitation with paid Checkout at phase exit; keep route admission and visit guards.
export const Route = createFileRoute("/my/serakki/claim/")({
	codeSplitGroupings: [],
	preload: false,
	beforeLoad: ({ context, abortController }) =>
		createClientOnlyFn(async () => {
			const grants = await context.rendererRuntime.runPromise(
				Effect.flatMap(MyCatalog, (catalog) => catalog.readEntitlementsFx),
				{
					signal: abortController.signal,
				},
			);
			if (grants.some(({ feature }) => feature === "serakki"))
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
