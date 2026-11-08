import { useRouter } from "@tanstack/react-router";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioSectionBar } from "~/authoring-shell/ui/StudioSectionBar";
import { useStudioFormNavigation } from "~/authoring-shell/ui/useStudioFormNavigation";
import { useStudioShellNavigation } from "~/authoring-shell/ui/useStudioShellNavigation";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { sectionLinkClassName } from "~/ui/constant/sectionLinkClassName";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { ShortcutLabel } from "~/ui/ui/ShortcutLabel";
import { useSectionShortcuts } from "~/ui/ui/useSectionShortcuts";

/** Counter sections use Studio's ordinary routed links and dirty-leave admission. */
export const StudioCounterSections = ({
	counterUid,
	disabled = false,
	editing = false,
	isNew = false,
}: {
	readonly counterUid: string;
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
					data-action={`open counter ${section.label.toLowerCase()}`}
					from={studioEntry}
					to={section.to}
					params={params}
					disabled={disabled || !navigation.enabled}
					activeOptions={{
						exact: true,
					}}
					activeProps={{
						"data-ui-selected": true,
					}}
					inactiveProps={{
						"data-ui-selected": false,
					}}
					className={sectionLinkClassName}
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
