import { createFileRoute, Outlet, useRouter } from "@tanstack/react-router";
import { useMemo } from "react";
import {
	EditorHostNavigationProvider,
	type EditorHostNavigation,
} from "~/authoring-shell/ui/EditorHostNavigation";
import { StudioEntryProvider } from "~/editor-entry/ui/StudioEntry";
import { requireStudioFn } from "~/entitlement/serverfn/EntitlementServerFns";
function useCloudEditorNavigation(): EditorHostNavigation {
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
	const navigation = useCloudEditorNavigation();
	return (
		<StudioEntryProvider value="/my/studio/$projectId">
			<EditorHostNavigationProvider value={navigation}>
				<Outlet />
			</EditorHostNavigationProvider>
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
