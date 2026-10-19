import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { lazy, useCallback, useState } from "react";
import { Effect } from "effect";
import { MyCatalog } from "~/my/service/MyCatalog";

const MyMiniClaim = lazy(
	createClientOnlyFn(() =>
		import("~/my/ui/MyMiniClaim").then((module) => ({
			default: module.MyMiniClaim,
		})),
	),
);

export const Route = createFileRoute("/my/mini/claim/")({
	preload: false,
	beforeLoad: ({ context, abortController }) =>
		createClientOnlyFn(async () => {
			const grants = await context.rendererRuntime.runPromise(
				Effect.flatMap(MyCatalog, (catalog) => catalog.readEntitlementsFx),
				{
					signal: abortController.signal,
				},
			);
			if (grants.some(({ feature }) => feature === "mini"))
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
	component: createClientOnlyFn(ClaimPage),
});

function ClaimPage() {
	const router = useRouter();
	const [visit] = useState(() => router.state.location);
	const navigateFn = Route.useNavigate();
	const onClaimedFn = useCallback(() => {
		// Accepted departure retires this visit's navigation before its retained checkout unmounts.
		if (router.state.location !== visit) return;
		void navigateFn({
			to: "/my/mini/claim/welcome",
			replace: true,
		});
	}, [
		navigateFn,
		router,
		visit,
	]);
	return (
		<MyMiniClaim
			catalog={Route.useRouteContext().rendererRuntime.runSync(MyCatalog)}
			onClaimedFn={onClaimedFn}
		/>
	);
}
