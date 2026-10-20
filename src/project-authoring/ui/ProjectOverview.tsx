import { useStudioEntry } from "~/editor-entry/ui/useStudioEntry";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { ArrowRight } from "lucide-react";

import { EditorOverviewCard } from "~/authoring-shell/ui/EditorOverviewCard";

import { ProjectNotesOverview } from "~/project-note/ui/ProjectNotesOverview";
import { useTranslator } from "~/translation/ui/useTranslator";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";

/** Presents project-wide content and artwork summaries. */
export const ProjectOverview = ({ project }: { readonly project: ProjectPayloadSchema.Type }) => {
	const studioEntry = useStudioEntry();

	const translator = useTranslator();
	const items = Array.from(project.config.itemById.values());
	const itemCount = items.length;
	const artworkCount = project.resources.filter(({ type }) => type === "artwork").length;

	return (
		<section
			className="grid gap-[var(--ak-viewport-gap)] min-[64rem]:grid-cols-2"
			data-ui="EditorProjectOverview"
		>
			<ProjectNotesOverview projectId={project.projectId} />
			<EditorOverviewCard
				body={translator
					.textFn(itemCount === 1 ? "Project item count" : "Project items count")
					.replace("{count}", String(itemCount))}
				action={
					<LinkButtonLink
						data-action="open project items"
						from={studioEntry}
						className="inline-flex items-center gap-1.5 opacity-75 hover:opacity-100"
						data-overview-id="items"
						data-ui="EditorProjectOverviewLink"
						params={{
							projectId: project.projectId,
						}}
						to="./editor/items/list"
					>
						{translator.textFn("Open")}
						<ArrowRight className="size-4" />
					</LinkButtonLink>
				}
				title={translator.textFn("Items")}
			/>
			<EditorOverviewCard
				body={translator
					.textFn("Project artwork count")
					.replace("{count}", String(artworkCount))}
				action={
					<LinkButtonLink
						data-action="open project artwork"
						from={studioEntry}
						className="inline-flex items-center gap-1.5 opacity-75 hover:opacity-100"
						data-overview-id="artwork"
						data-ui="EditorProjectOverviewLink"
						params={{
							projectId: project.projectId,
						}}
						to="./artwork"
					>
						{translator.textFn("Open")}
						<ArrowRight className="size-4" />
					</LinkButtonLink>
				}
				title={translator.textFn("Artwork")}
			/>
		</section>
	);
};
