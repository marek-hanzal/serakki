import { formatForDisplay } from "@tanstack/react-hotkeys";
import { PackagePlus } from "lucide-react";
import type { PropsWithChildren } from "react";

import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioArtworkByUid } from "~studio/artwork-authoring/ui/useStudioArtworkByUid";
import { CreateItemLink } from "~studio/item-authoring/ui/CreateItemLink";
import { StudioVisualDetail } from "~studio/resource-authoring/ui/StudioVisualDetail";
import { ShortcutLabel } from "~studio/studio-control/ui/ShortcutLabel";
import { Tooltip } from "~/primitive/ui/Tooltip";

/** Artwork adds Item creation to the shared visual detail navigation. */
export const StudioArtworkDetail = ({
	children,
	contentMode,
	filter,
	help,
	query,
	resourceUid,
	sectionTitle,
}: PropsWithChildren<Omit<StudioVisualDetail.Props, "type" | "extraActions">>) => {
	const project = useStudioProject();
	const resource = useStudioArtworkByUid(resourceUid);
	const extraActions =
		resource === undefined ? undefined : (
			<Tooltip
				content={`Create item · ${formatForDisplay({
					key: "c",
				})}`}
				placement="bottom"
			>
				<CreateItemLink
					dataUi="StudioArtworkCreateItem"
					defaultTitle={resource.title}
					projectId={project.projectId}
					resourceUid={resource.uid}
					shortcut="c"
					variant="link"
					className="group/shortcut inline-flex items-center gap-1.5 text-sm text-muted"
				>
					<PackagePlus className="size-4" />
					<ShortcutLabel
						label="Create item"
						shortcut="c"
					/>
				</CreateItemLink>
			</Tooltip>
		);
	return (
		<StudioVisualDetail
			contentMode={contentMode}
			sectionTitle={sectionTitle}
			extraActions={extraActions}
			filter={filter}
			help={help}
			query={query}
			resourceUid={resourceUid}
			type="artwork"
		>
			{children}
		</StudioVisualDetail>
	);
};
