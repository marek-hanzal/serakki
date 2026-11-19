import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { ArrowRight } from "lucide-react";

import { StudioOverviewCard } from "~studio/authoring-shell/ui/StudioOverviewCard";

import { ProjectNotesOverview } from "~studio/project-note/ui/ProjectNotesOverview";
import { LinkButtonLink } from "~studio/ui/ui/LinkButtonLink";

/** Presents project-wide content and artwork summaries. */
export const ProjectOverview = ({ project }: { readonly project: ProjectPayloadSchema.Type }) => {
	const studioEntry = useStudioEntry();

	const items = Array.from(project.config.itemById.values());
	const itemCount = items.length;
	const artworkCount = project.resources.filter(({ type }) => type === "artwork").length;

	return (
		<section
			className="grid gap-[var(--ak-viewport-gap)] min-[64rem]:grid-cols-2"
			data-ui="StudioProjectOverview"
		>
			<ProjectNotesOverview projectId={project.projectId} />
			<StudioOverviewCard
				body={`${itemCount} ${itemCount === 1 ? "item" : "items"}`}
				action={
					<LinkButtonLink
						data-action="open project items"
						from={studioEntry}
						className="inline-flex items-center gap-1.5 opacity-75 hover:opacity-100"
						data-overview-id="items"
						data-ui="StudioProjectOverviewLink"
						params={{
							projectId: project.projectId,
						}}
						to="./items/list"
					>
						Open
						<ArrowRight className="size-4" />
					</LinkButtonLink>
				}
				title="Items"
			/>
			<StudioOverviewCard
				body={`${artworkCount} artwork`}
				action={
					<LinkButtonLink
						data-action="open project artwork"
						from={studioEntry}
						className="inline-flex items-center gap-1.5 opacity-75 hover:opacity-100"
						data-overview-id="artwork"
						data-ui="StudioProjectOverviewLink"
						params={{
							projectId: project.projectId,
						}}
						to="./artwork"
					>
						Open
						<ArrowRight className="size-4" />
					</LinkButtonLink>
				}
				title="Artwork"
			/>
		</section>
	);
};
