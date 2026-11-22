import { useRouter } from "@tanstack/react-router";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioSectionBar } from "~studio/authoring-shell/ui/StudioSectionBar";
import { StudioSectionShortcutNavigation } from "~studio/authoring-shell/ui/StudioSectionShortcutNavigation";
import { useStudioFormNavigation } from "~studio/authoring-shell/ui/useStudioFormNavigation";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";

const sections = [
	{
		label: "Overview",
		shortcut: "o",
		value: "overview",
	},
	{
		label: "Delete",
		shortcut: "d",
		value: "delete",
	},
] as const;

// Overview returns to the page's own mode; Delete, offered only from the View, leaves to the saved Counter's delete route.
const overviewRoutes = {
	detail: "/studio/$projectId/counters/$counterUid/detail",
	delete: "/studio/$projectId/counters/$counterUid/detail",
	form: "/studio/$projectId/counters/$counterUid/form",
	new: "/studio/$projectId/counters/new",
} as const;

/** Counter sections are sibling routes; leaving a dirty draft passes Studio's leave admission. */
export const StudioCounterSections = ({
	counterUid,
	disabled = false,
	page,
}: {
	readonly counterUid: number;
	readonly disabled?: boolean;
	readonly page: keyof typeof overviewRoutes;
}) => {
	const project = useStudioProject();
	const router = useRouter();
	const navigation = useStudioShellNavigation();
	const { navigateFn } = useStudioFormNavigation({
		projectId: project.projectId,
		identity: `counter-sections:${counterUid}`,
	});
	return (
		<StudioSectionBar>
			<StudioSectionShortcutNavigation
				dataUi="CounterSection"
				value={page === "delete" ? "delete" : "overview"}
				enabled={!disabled && navigation.enabled}
				options={page === "detail" || page === "delete" ? sections : sections.slice(0, 1)}
				onChangeFn={(section) =>
					void navigateFn(
						router.buildLocation({
							to:
								section === "delete"
									? "/studio/$projectId/counters/$counterUid/delete"
									: overviewRoutes[page],
							params: {
								projectId: project.projectId,
								counterUid,
							},
						}),
					)
				}
			/>
		</StudioSectionBar>
	);
};
