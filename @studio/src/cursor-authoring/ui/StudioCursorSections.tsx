import type { CursorSlotEnumSchema } from "~/game-config/schema/CursorSlotEnumSchema";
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

const sections = [
	{
		label: "Edit",
		shortcut: "e",
		to: "./cursors/$cursorId/edit",
	},
	{
		label: "Delete",
		shortcut: "d",
		to: "./cursors/$cursorId/delete",
	},
] as const;

/** Cursor tabs share native routes and local section keys, including the ordinary dirty-leave decision. */
export const StudioCursorSections = ({
	cursorId,
	disabled = false,
}: {
	readonly cursorId: CursorSlotEnumSchema.Type;
	readonly disabled?: boolean;
}) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const router = useRouter();
	const navigation = useStudioShellNavigation();
	const { canActFn, navigateFn } = useStudioFormNavigation({
		projectId: project.projectId,
		identity: `cursor-sections:${cursorId}`,
	});
	useSectionShortcuts({
		enabled: !disabled && navigation.enabled,
		options: sections,
		onSelectFn: (section) => {
			if (!canActFn()) return;
			void navigateFn(
				router.buildLocation({
					from: studioEntry,
					to: section.to,
					params: {
						projectId: project.projectId,
						cursorId,
					},
				}),
			);
		},
	});
	return (
		<StudioSectionBar>
			{sections.map((section) => (
				<LinkButtonLink
					key={section.to}
					data-action={`open cursor ${section.label.toLowerCase()}`}
					from={studioEntry}
					to={section.to}
					params={{
						projectId: project.projectId,
						cursorId,
					}}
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
