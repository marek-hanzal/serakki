import { createFileRoute, Outlet, useRouter } from "@tanstack/react-router";
import { Effect } from "effect";
import { useMemo } from "react";
import {
	EditorHostNavigationProvider,
	type EditorHostNavigation,
} from "~/authoring-shell/ui/EditorHostNavigation";
import { StudioEntryProvider } from "~/editor-entry/ui/StudioEntry";
function useCloudEditorNavigation(): EditorHostNavigation {
	const router = useRouter();
	return useMemo(
		() => ({
			leaveFn: async (_reason, signal) => {
				signal.throwIfAborted();
				await router.navigate({
					to: "/my/dashboard",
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
		Effect.runPromise(context.cloudPreferencesFx, {
			signal: abortController.signal,
		}),
	component: CloudStudioLayout,
});
