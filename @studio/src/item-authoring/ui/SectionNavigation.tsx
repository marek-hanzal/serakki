import { useRouter } from "@tanstack/react-router";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioSectionShortcutNavigation } from "~studio/authoring-shell/ui/StudioSectionShortcutNavigation";
import { useStudioFormNavigation } from "~studio/authoring-shell/ui/useStudioFormNavigation";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { ItemSections } from "~studio/item-authoring/constant/ItemSections";
import type { ItemFormSeed } from "~studio/item-authoring/type/ItemFormSeed";
import type { SectionId } from "~studio/item-authoring/type/SectionId";

const DetailOptions = ItemSections.flatMap(({ shortcut, ...section }) =>
	shortcut === undefined
		? []
		: [
				{
					...section,
					shortcut,
				},
			],
);
const FormOptions = DetailOptions.filter(({ value }) => value !== "delete");

/** Item sections are sibling routes of one View or Edit visit; a form keeps its creation seed. */
export const SectionNavigation = ({
	mode,
	itemUid,
	sectionId,
	seed,
}: {
	readonly mode: "detail" | "form";
	readonly itemUid: number;
	readonly sectionId: SectionId;
	readonly seed?: ItemFormSeed;
}) => {
	const { projectId } = useStudioProject();
	const router = useRouter();
	const navigation = useStudioShellNavigation();
	const { navigateFn } = useStudioFormNavigation({
		projectId,
		identity: `item-sections:${itemUid}`,
	});
	return (
		<StudioSectionShortcutNavigation
			dataUi="StudioItemSection"
			value={sectionId}
			enabled={navigation.enabled}
			options={mode === "detail" ? DetailOptions : FormOptions}
			onChangeFn={(section) =>
				void navigateFn(
					router.buildLocation({
						to:
							mode === "detail"
								? "/studio/$projectId/items/$itemUid/detail/$sectionId"
								: "/studio/$projectId/items/$itemUid/form/$sectionId",
						params: {
							projectId,
							itemUid,
							sectionId: section,
						},
						search: seed,
					}),
				)
			}
		/>
	);
};
