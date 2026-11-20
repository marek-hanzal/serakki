import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { match, P } from "ts-pattern";
import { Trash2 } from "lucide-react";

import { StudioResourceThumbnail } from "~studio/authoring-form/ui/StudioResourceThumbnail";
import { StudioArtworkDetailLink } from "~studio/artwork-authoring/ui/StudioArtworkDetailLink";
import type { ArtworkCatalogFilterSchema } from "~studio/artwork-authoring/schema/ArtworkCatalogFilterSchema";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { Button } from "~/primitive/ui/Button";
import { ButtonLink } from "~studio/studio-control/ui/ButtonLink";

interface NoteResourceLinksProps {
	readonly resourceUids: ReadonlyArray<number>;
	readonly requiredResourceUid?: number;
	readonly disabled: boolean;
	readonly filter?: ArtworkCatalogFilterSchema.Type;
	readonly query?: string;
	readonly onChangeFn?: (resourceUids: ReadonlyArray<number>) => void;
	readonly onUnlinkFn?: (resourceUid: number) => void;
}

/** Resolves each resource relationship without treating Notes as runtime usage. */
export const NoteResourceLinks = ({
	resourceUids,
	requiredResourceUid,
	disabled,
	filter,
	query,
	onChangeFn,
	onUnlinkFn,
}: NoteResourceLinksProps) => {
	const studioEntry = useStudioEntry();

	const project = useStudioProject();
	if (resourceUids.length === 0) return null;
	return (
		<div
			className="grid min-w-0 gap-3"
			data-ui="StudioNoteResourceLinks"
		>
			<span className="text-sm font-semibold">Resources:</span>
			<div className="flex flex-wrap gap-2">
				{resourceUids.map((resourceUid) => {
					const resource = project.resources.find(
						(candidate) =>
							candidate.uid === resourceUid && candidate.type !== "material",
					);
					return (
						<div
							key={resourceUid}
							className="flex min-w-0 items-center gap-1 rounded-xl border border-line bg-canvas/50 p-1"
						>
							{match(resource)
								.with(
									{
										type: "artwork",
									},
									(resource) => (
										<StudioArtworkDetailLink
											resourceUid={resourceUid}
											filter={filter}
											query={query}
											className="flex min-w-0 items-center gap-2 pr-2 text-sm"
										>
											<StudioResourceThumbnail
												resourceUid={resourceUid}
												size="sm"
											/>
											<span className="truncate">{resource.title}</span>
										</StudioArtworkDetailLink>
									),
								)
								.with(
									{
										type: "image",
									},
									(resource) => (
										<ButtonLink
											data-action={`open image ${resourceUid}`}
											from={studioEntry}
											to="./images/$resourceUid/detail/overview"
											params={{
												projectId: project.projectId,
												resourceUid,
											}}
											className="flex min-h-0 min-w-0 items-center gap-2 border-0 bg-transparent p-0 pr-2 text-left text-sm font-normal text-accent shadow-none hover:bg-transparent hover:text-accent-hover"
										>
											<StudioResourceThumbnail
												resourceUid={resourceUid}
												size="sm"
											/>
											<span className="truncate">{resource.title}</span>
										</ButtonLink>
									),
								)
								.with(
									{
										type: P.union("music", "sfx"),
									},
									(resource) => (
										<ButtonLink
											data-action={`open ${resource.type} ${resourceUid}`}
											from={studioEntry}
											to={
												resource.type === "music"
													? "./music/$resourceUid/$sectionId"
													: "./sfx/$resourceUid/$sectionId"
											}
											params={{
												projectId: project.projectId,
												resourceUid,
												sectionId: "view",
											}}
											className="flex min-h-0 min-w-0 items-center gap-2 border-0 bg-transparent p-0 pr-2 text-left text-sm font-normal text-accent shadow-none hover:bg-transparent hover:text-accent-hover"
										>
											<StudioResourceThumbnail
												resourceUid={resourceUid}
												size="sm"
											/>
											<span className="truncate">
												{resource.title ?? resourceUid}
											</span>
										</ButtonLink>
									),
								)
								.with(
									P.union(undefined, {
										type: "material",
									}),
									() => (
										<span
											className="px-2 text-sm text-muted"
											data-ui="StudioNoteMissingResource"
										>
											Unavailable resource · {resourceUid}
										</span>
									),
								)
								.exhaustive()}

							<Button
								data-action={`unlink resource ${resourceUid}`}
								className="size-8 min-h-0 shrink-0 border-0 bg-transparent p-0 text-muted shadow-none hover:text-danger"
								data-ui="StudioNoteUnlinkResource"
								disabled={disabled || requiredResourceUid === resourceUid}
								onClick={() => {
									if (disabled || requiredResourceUid === resourceUid) return;
									if (onChangeFn !== undefined)
										onChangeFn(
											resourceUids.filter(
												(linkedId) => linkedId !== resourceUid,
											),
										);
									else onUnlinkFn?.(resourceUid);
								}}
							>
								<Trash2 className="size-4" />
							</Button>
						</div>
					);
				})}
			</div>
		</div>
	);
};
