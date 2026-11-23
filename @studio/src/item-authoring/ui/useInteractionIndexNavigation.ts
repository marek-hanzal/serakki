import { useRouter } from "@tanstack/react-router";
import { useMemo } from "react";
import { useStudioCatalogNavigation } from "~studio/authoring-shell/ui/useStudioCatalogNavigation";

export namespace useInteractionIndexNavigation {
	export interface Props {
		readonly mode: "detail" | "form";
		readonly projectId: string;
		readonly itemUid: number;
		readonly sectionId: string;
	}
}

/** Replaces the selected interaction index of the current Apply/Receive visit under catalog admission. */
export const useInteractionIndexNavigation = ({
	mode,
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
		routeId: `/_app/studio/$projectId/items/$itemUid/${mode}/$sectionId`,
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
