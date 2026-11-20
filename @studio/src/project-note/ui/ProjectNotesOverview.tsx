import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { match, P } from "ts-pattern";
import { ArrowRight } from "lucide-react";

import { StudioOverviewCard } from "~studio/authoring-shell/ui/StudioOverviewCard";
import { useProjectNotes } from "~studio/project-note/ui/useProjectNotes";

import { LinkButtonLink } from "~/primitive/ui/LinkButtonLink";
import { Markdown } from "~/primitive/ui/Markdown";

const dateFormatter = new Intl.DateTimeFormat("en", {
	dateStyle: "medium",
	timeStyle: "short",
});

/** Presents the newest project Note as a bounded Markdown preview. */
export const ProjectNotesOverview = ({ projectId }: { readonly projectId: string }) => {
	const studioEntry = useStudioEntry();

	const notes = useProjectNotes(projectId);
	const latest = notes.notes[0];
	return (
		<StudioOverviewCard
			body={
				latest === undefined ? (
					match(notes)
						.with(
							{
								loaded: true,
							},
							() => "Your notes will live here",
						)
						.with(
							{
								error: P.optional(undefined),
							},
							() => "Loading notes…",
						)
						.otherwise(() => "Notes are unavailable.")
				) : (
					<div className="grid gap-3">
						<time
							className="text-xs font-normal text-subtle"
							dateTime={new Date(latest.updatedAtMs).toISOString()}
						>
							{dateFormatter.format(latest.updatedAtMs)}
						</time>
						<div className="max-h-48 min-w-0 overflow-hidden break-words">
							<Markdown>{latest.content}</Markdown>
						</div>
					</div>
				)
			}
			dataUi="StudioProjectNotesOverview"
			action={
				<LinkButtonLink
					data-action="open project notes"
					from={studioEntry}
					className="inline-flex items-center gap-1.5 opacity-75 hover:opacity-100"
					data-overview-id="notes"
					data-ui="StudioProjectOverviewLink"
					params={{
						projectId,
					}}
					to="./notes"
				>
					Open
					<ArrowRight className="size-4" />
				</LinkButtonLink>
			}
			title="Notes"
		/>
	);
};
