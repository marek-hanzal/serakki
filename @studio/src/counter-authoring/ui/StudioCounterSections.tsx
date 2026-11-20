import { useRouter } from "@tanstack/react-router";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { studioSectionLinkAppearance } from "~studio/authoring-shell/constant/studioSectionLinkAppearance";
import { StudioSectionBar } from "~studio/authoring-shell/ui/StudioSectionBar";
import { useStudioFormNavigation } from "~studio/authoring-shell/ui/useStudioFormNavigation";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { LinkButtonLink } from "~/primitive/ui/LinkButtonLink";
import { ShortcutLabel } from "~studio/studio-control/ui/ShortcutLabel";
import { useSectionShortcuts } from "~studio/studio-control/ui/useSectionShortcuts";

/** Counter sections use Studio's ordinary routed links and dirty-leave admission. */
export const StudioCounterSections = ({
	counterUid,
	disabled = false,
	editing = false,
	isNew = false,
}: {
	readonly counterUid: number;
	readonly disabled?: boolean;
	readonly editing?: boolean;
	readonly isNew?: boolean;
}) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const router = useRouter();
	const navigation = useStudioShellNavigation();
	const { navigateFn } = useStudioFormNavigation({
		projectId: project.projectId,
		identity: `counter-sections:${counterUid}`,
	});
	const definitionRoute = editing
		? "./counters/$counterUid/form"
		: "./counters/$counterUid/detail";
	const sections = [
		{
			label: "Overview",
			shortcut: "o",
			to: isNew ? "./counters/new" : definitionRoute,
		},
		...(isNew
			? []
			: [
					{
						label: "Delete",
						shortcut: "d",
						to: "./counters/$counterUid/delete" as const,
					},
				]),
	];
	const params = {
		projectId: project.projectId,
		counterUid,
	};
	useSectionShortcuts({
		enabled: !disabled && navigation.enabled,
		options: sections,
		onSelectFn: ({ to }) =>
			void navigateFn(
				router.buildLocation({
					from: studioEntry,
					to,
					params,
				}),
			),
	});
	return (
		<StudioSectionBar>
			{sections.map((section) => (
				<LinkButtonLink
					key={section.to}
					data-action={`open counter ${section.label.toLowerCase()}`}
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
