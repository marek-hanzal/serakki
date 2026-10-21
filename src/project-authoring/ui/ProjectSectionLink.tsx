import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { ShortcutLabel } from "~/ui/ui/ShortcutLabel";
import { formatForDisplay } from "@tanstack/react-hotkeys";

import { useTranslator } from "~/translation/ui/useTranslator";
import { sectionLinkClassName } from "~/ui/constant/sectionLinkClassName";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { Tooltip } from "~/ui/ui/Tooltip";
import type { ProjectSectionDescriptor } from "~/project-authoring/type/ProjectSectionDescriptor";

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

	const translator = useTranslator();
	const label = translator.textFn(section.label);
	const link = (
		<LinkButtonLink
			data-action={`${destination === "form" ? "edit" : "open"} project ${section.id}`}
			from={studioEntry}
			to={
				destination === "detail"
					? "./project/detail/$sectionId"
					: "./project/form/$sectionId"
			}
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
