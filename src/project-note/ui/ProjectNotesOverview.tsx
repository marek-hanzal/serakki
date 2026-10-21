import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { match, P } from "ts-pattern";
import { ArrowRight } from "lucide-react";

import { StudioOverviewCard } from "~/authoring-shell/ui/StudioOverviewCard";
import { useProjectNotes } from "~/project-note/ui/useProjectNotes";
import { useTranslator } from "~/translation/ui/useTranslator";
import { Tx } from "~/translation/ui/Tx";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { Markdown } from "~/ui/ui/Markdown";

const dateFormatter = new Intl.DateTimeFormat(undefined, {
	dateStyle: "medium",
	timeStyle: "short",
});

/** Presents the newest project Note as a bounded Markdown preview. */
export const ProjectNotesOverview = ({ projectId }: { readonly projectId: string }) => {
	const studioEntry = useStudioEntry();

	const translator = useTranslator();
	const notes = useProjectNotes(projectId);
	const latest = notes.notes[0];
	return (
		<StudioOverviewCard
			body={
				latest === undefined ? (
					<Tx
						label={match(notes)
							.with(
								{
									loaded: true,
								},
								() => "Notes empty title",
							)
							.with(
								{
									error: P.optional(undefined),
								},
								() => "Loading notes…",
							)
							.otherwise(() => "Notes unavailable")}
					/>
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
					<Tx label="Open" />
					<ArrowRight className="size-4" />
				</LinkButtonLink>
			}
			title={translator.textFn("Notes")}
		/>
	);
};
