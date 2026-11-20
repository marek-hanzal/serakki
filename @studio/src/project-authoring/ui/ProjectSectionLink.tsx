import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { ShortcutLabel } from "~studio/studio-control/ui/ShortcutLabel";
import { formatForDisplay } from "@tanstack/react-hotkeys";

import { sectionLinkClassName } from "~/primitive/constant/sectionLinkClassName";
import { LinkButtonLink } from "~/primitive/ui/LinkButtonLink";
import { Tooltip } from "~/primitive/ui/Tooltip";
import type { ProjectSectionDescriptor } from "~studio/project-authoring/type/ProjectSectionDescriptor";

export const ProjectSectionLink = ({
	destination,
	projectId,
	section,
}: {
	readonly destination: "detail" | "form";
	readonly projectId: string;
	readonly section: ProjectSectionDescriptor;
}) => {
	const studioEntry = useStudioEntry();

	const label = section.label;
	const target = section.id === "translations" ? "detail" : destination;
	const link = (
		<LinkButtonLink
			data-action={`${target === "form" ? "edit" : "open"} project ${section.id}`}
			from={studioEntry}
			to={target === "detail" ? "./project/detail/$sectionId" : "./project/form/$sectionId"}
			params={{
				projectId,
				sectionId: section.id,
			}}
			activeOptions={{
				exact: true,
			}}
			activeProps={{
				"data-ui-selected": true,
			}}
			className={sectionLinkClassName}
		>
			<ShortcutLabel
				label={label}
				shortcut={section.shortcut}
			/>
		</LinkButtonLink>
	);
	return (
		<Tooltip
			content={`${label} · ${formatForDisplay({
				key: section.shortcut,
			})}`}
			placement="bottom"
		>
			{link}
		</Tooltip>
	);
};
