import { createFileRoute, Outlet, useRouter } from "@tanstack/react-router";
import { useMemo } from "react";
import { StudioHostNavigationProvider } from "~/authoring-shell/ui/StudioHostNavigationProvider";
import type { StudioHostNavigation } from "~/authoring-shell/type/StudioHostNavigation";
import { StudioEntryProvider } from "~/studio-entry/ui/StudioEntryProvider";
import { requireStudioFn } from "~/entitlement/serverfn/requireStudioFn";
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
	beforeLoad: ({ context, abortController }) =>
		requireStudioFn({
			fetch: context.cloudAuth.fetchFn,
			signal: abortController.signal,
		}),
	component: CloudStudioLayout,
});
