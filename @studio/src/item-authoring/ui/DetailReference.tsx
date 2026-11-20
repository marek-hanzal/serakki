import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import type { ReactNode } from "react";
import { ButtonLink } from "~studio/studio-control/ui/ButtonLink";
import { StudioItemThumbnail } from "~studio/authoring-form/ui/StudioItemThumbnail";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";

/** Links one known Item reference to its identity section. */
export const DetailReference = ({
	itemUid,
	description,
	eyebrow,
}: {
	readonly itemUid: number;
	readonly description?: ReactNode;
	readonly eyebrow?: ReactNode;
}) => {
	const studioEntry = useStudioEntry();

	const project = useStudioProject();
	const item = project.config.itemById.get(itemUid);
	if (item === undefined)
		return (
			<span className="min-w-0 break-all font-mono text-sm font-medium text-muted">
				{eyebrow}
				{itemUid} Missing item marker
			</span>
		);
	return (
		<ButtonLink
			data-action={`open item ${item.uid} identity`}
			from={studioEntry}
			to="./items/$itemUid/detail/$sectionId"
			params={{
				itemUid: item.uid,
				projectId: project.projectId,
				sectionId: "identity",
			}}
			className="group min-h-0 min-w-0 justify-start gap-3 border-0 bg-transparent p-0 text-left shadow-none hover:bg-transparent"
		>
			<StudioItemThumbnail
				className="rounded-lg bg-surface/45 transition-colors group-hover:bg-accent/8"
				imageClassName="p-0.5"
				materialUid={item.artwork.materialUid}
				size="sm"
			/>
			<span className="min-w-0">
				{eyebrow === undefined ? null : (
					<span className="block [&>span]:transition-colors group-hover:[&>span]:text-accent">
						{eyebrow}
					</span>
				)}
				<span className="block truncate font-medium text-foreground transition-colors group-hover:text-accent">
					{item.title}
				</span>
				{description === undefined ? null : (
					<span className="mt-0.5 block whitespace-normal text-xs font-normal text-muted transition-colors group-hover:text-accent">
						{description}
					</span>
				)}
			</span>
		</ButtonLink>
	);
};
