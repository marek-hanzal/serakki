import { useRouter } from "@tanstack/react-router";
import { useMemo } from "react";
import { useStudioCatalogNavigation } from "~studio/authoring-shell/ui/useStudioCatalogNavigation";

export namespace useInteractionIndexNavigation {
	export interface Props {
		readonly projectId: string;
		readonly itemUid: number;
		readonly sectionId: string;
	}
}

/** Replaces the selected interaction index of the current Apply/Receive form visit under catalog admission. */
export const useInteractionIndexNavigation = ({
	projectId,
	itemUid,
	sectionId,
}: useInteractionIndexNavigation.Props) => {
	const router = useRouter();
	const routeParams = useMemo(
		() => ({
			itemUid,
			sectionId,
		}),
		[
			itemUid,
			sectionId,
		],
	);
	const navigation = useStudioCatalogNavigation({
		routeId: "/_app/studio/$projectId/items/$itemUid/form/$sectionId",
		projectId,
		routeParams,
	});
	return (interaction: number | undefined) =>
		navigation.replaceFn(() =>
			router.buildLocation({
				to: ".",
				search: (current: Record<string, unknown>) => ({
					...current,
					interaction,
				}),
			}),
		);
};
