import type { z } from "zod";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { useRouter } from "@tanstack/react-router";
import { useCallback } from "react";

import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioFormNavigation } from "~studio/authoring-shell/ui/useStudioFormNavigation";
import type { SpaceSection } from "~studio/space-authoring/type/SpaceSection";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";

export namespace useSpaceFormNavigation {
	export interface Props {
		readonly space?: z.infer<typeof SpaceSchema>;
		readonly section: SpaceSection;
	}

	export interface Output {
		readonly onSavedFn: (spaceUid: number) => Promise<void>;
		readonly discardFn: (missing: boolean) => Promise<void>;
	}
}

/** Admits discard through the shared owner before choosing the retained draft's destination. */
export const useSpaceFormNavigation = ({
	space,
	section,
}: useSpaceFormNavigation.Props): useSpaceFormNavigation.Output => {
	const studioEntry = useStudioEntry();
	const router = useRouter();
	const { projectId } = useStudioProject();
	const navigation = useStudioFormNavigation({
		projectId,
		identity: `space:${space?.uid ?? "new"}:${section}`,
	});
	const onSavedFn = useCallback(
		(spaceUid: number) =>
			navigation.navigateFn(
				router.buildLocation({
					from: studioEntry,
					to: "./spaces/$spaceUid/detail/$sectionId",
					params: {
						projectId,
						spaceUid,
						sectionId: section,
					},
				}),
				true,
			),
		[
			studioEntry,
			router,
			navigation,
			projectId,
			section,
		],
	);
	const discardFn = useCallback(
		async (missing: boolean) => {
			if (space === undefined || missing) {
				await navigation.discardFn(
					router.buildLocation({
						from: studioEntry,
						to: "./spaces",
						params: {
							projectId,
						},
					}),
				);
			} else {
				await navigation.discardFn(
					router.buildLocation({
						from: studioEntry,
						to: "./spaces/$spaceUid/detail/$sectionId",
						params: {
							projectId,
							spaceUid: space.uid,
							sectionId: section,
						},
					}),
				);
			}
		},
		[
			studioEntry,
			router,
			navigation,
			projectId,
			section,
			space,
		],
	);
	return {
		onSavedFn,
		discardFn,
	};
};
