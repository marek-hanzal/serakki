import { useRouter } from "@tanstack/react-router";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { studioSectionLinkAppearance } from "~/authoring-shell/constant/studioSectionLinkAppearance";
import { StudioSectionBar } from "~/authoring-shell/ui/StudioSectionBar";
import { useStudioFormNavigation } from "~/authoring-shell/ui/useStudioFormNavigation";
import { useStudioShellNavigation } from "~/authoring-shell/ui/useStudioShellNavigation";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { ShortcutLabel } from "~/ui/ui/ShortcutLabel";
import { useSectionShortcuts } from "~/ui/ui/useSectionShortcuts";

/** Group sections use Studio's ordinary routed links and dirty-leave admission. */
export const StudioGroupSections = ({
	groupUid,
	disabled = false,
	editing = false,
	isNew = false,
}: {
	readonly groupUid: string;
	readonly disabled?: boolean;
	readonly editing?: boolean;
	readonly isNew?: boolean;
}) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const router = useRouter();
	const navigation = useStudioShellNavigation();
	const { canActFn, navigateFn } = useStudioFormNavigation({
		projectId: project.projectId,
		identity: `group-sections:${groupUid}`,
	});
	const definitionRoute = editing ? "./groups/$groupUid/form" : "./groups/$groupUid/detail";
	const sections = [
		{
			label: "Overview",
			shortcut: "o",
			to: isNew ? "./groups/new" : definitionRoute,
		},
		...(isNew
			? []
			: [
					{
						label: "Delete",
						shortcut: "d",
						to: "./groups/$groupUid/delete" as const,
					},
				]),
	];
	const params = {
		projectId: project.projectId,
		groupUid,
	};
	useSectionShortcuts({
		enabled: !disabled && navigation.enabled,
		options: sections,
		onSelectFn: (section) => {
			if (!canActFn()) return;
			void navigateFn(
				router.buildLocation({
					from: studioEntry,
					to: section.to,
					params,
				}),
			);
		},
	});
	return (
		<StudioSectionBar>
			{sections.map((section) => (
				<LinkButtonLink
					key={section.to}
					data-action={`open group ${section.label.toLowerCase()}`}
					from={studioEntry}
					to={section.to}
					params={params}
					disabled={disabled || !navigation.enabled}
					{...studioSectionLinkAppearance}
				>
					<ShortcutLabel
						label={section.label}
						shortcut={section.shortcut}
					/>
				</LinkButtonLink>
			))}
		</StudioSectionBar>
	);
};
