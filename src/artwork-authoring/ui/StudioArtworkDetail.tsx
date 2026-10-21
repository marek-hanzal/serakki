import { formatForDisplay } from "@tanstack/react-hotkeys";
import { PackagePlus } from "lucide-react";
import type { PropsWithChildren } from "react";

import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useStudioArtworkByUid } from "~/artwork-authoring/ui/useStudioArtworkByUid";
import { CreateItemLink } from "~/item-authoring/ui/CreateItemLink";
import { StudioVisualDetail } from "~/resource-authoring/ui/StudioVisualDetail";
import { useTranslator } from "~/translation/ui/useTranslator";
import { ShortcutLabel } from "~/ui/ui/ShortcutLabel";
import { Tooltip } from "~/ui/ui/Tooltip";

/** Artwork adds Item creation to the shared visual detail navigation. */
export const StudioArtworkDetail = ({
	children,
	contentMode,
	filter,
	help,
	query,
	resourceUid,
}: PropsWithChildren<Omit<StudioVisualDetail.Props, "type" | "extraActions">>) => {
	const project = useStudioProject();
	const translator = useTranslator();
	const resource = useStudioArtworkByUid(resourceUid);
	const extraActions =
		resource === undefined ? undefined : (
			<Tooltip
				content={`${translator.textFn("Create item")} · ${formatForDisplay({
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
						label={translator.textFn("Create item")}
						shortcut="c"
					/>
				</CreateItemLink>
			</Tooltip>
		);
	return (
		<StudioVisualDetail
			contentMode={contentMode}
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
