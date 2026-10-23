import { createFileRoute, Outlet, redirect, useRouter } from "@tanstack/react-router";
import { Effect, Exit } from "effect";
import { useMemo } from "react";
import { StudioHostNavigationProvider } from "~/authoring-shell/ui/StudioHostNavigationProvider";
import type { StudioHostNavigation } from "~/authoring-shell/type/StudioHostNavigation";
import { StudioEntryProvider } from "~/studio-entry/ui/StudioEntryProvider";
import { EntitlementError } from "~/entitlement/error/EntitlementError";
import { readHttpEntitlementsFx } from "~/entitlement/fx/readHttpEntitlementsFx";
import { MyProductAccessFailure } from "~/my/ui/MyProductAccessFailure";
function useCloudStudioNavigation(): StudioHostNavigation {
	const router = useRouter();
	return useMemo(
		() => ({
			leaveFn: async (_reason, signal) => {
				signal.throwIfAborted();
				await router.navigate({
					to: "/my/studio/home",
				});
			},
		}),
		[
			router,
		],
	);
}
function CloudStudioLayout() {
	const navigation = useCloudStudioNavigation();
	return (
		<StudioEntryProvider value="/my/studio/$projectId">
			<StudioHostNavigationProvider value={navigation}>
				<Outlet />
			</StudioHostNavigationProvider>
		</StudioEntryProvider>
	);
}
export const Route = createFileRoute("/my/studio")({
	beforeLoad: async ({ context, abortController }) => {
		const exit = await Effect.runPromiseExit(
			readHttpEntitlementsFx(context.cloudAuth.fetchFn),
			{
				signal: abortController.signal,
			},
		);
		if (Exit.isFailure(exit)) throw exit.cause;
		if (exit.value.some(({ feature }) => feature === "studio")) return;
		if (!exit.value.some(({ feature }) => feature === "serakki"))
			throw redirect({
				to: "/my/serakki/claim",
				replace: true,
			});
		throw new EntitlementError({
			reason: "forbidden",
		});
	},
	component: CloudStudioLayout,
	errorComponent: MyProductAccessFailure,
});
