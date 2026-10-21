import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { Tx } from "~/translation/ui/Tx";
import { Link } from "@tanstack/react-router";
import { Trash2 } from "lucide-react";

import { StudioItemThumbnail } from "~/authoring-form/ui/StudioItemThumbnail";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { Button } from "~/ui/ui/Button";

interface NoteItemLinksProps {
	readonly itemUids: ReadonlyArray<string>;
	readonly requiredItemUid?: string;
	readonly disabled: boolean;
	readonly onChangeFn?: (itemUids: ReadonlyArray<string>) => void;
	readonly onUnlinkFn?: (itemUid: string) => void;
}

/** Resolves stable note relationships through the current project item presentation. */
export const NoteItemLinks = ({
	itemUids,
	requiredItemUid,
	disabled,
	onChangeFn,
	onUnlinkFn,
}: NoteItemLinksProps) => {
	const studioEntry = useStudioEntry();

	const project = useStudioProject();
	const items = Array.from(project.config.itemById.values());
	if (itemUids.length === 0) return null;
	return (
		<div
			className="grid min-w-0 gap-3"
			data-ui="StudioNoteItemLinks"
		>
			<span className="text-sm font-semibold">
				<Tx label="Items" />:
			</span>
			<div className="flex flex-wrap gap-2">
				{itemUids.map((itemUid) => {
					const item = items.find((candidate) => candidate.uid === itemUid);
					return (
						<div
							className="flex min-w-0 items-center gap-1 rounded-xl border border-line bg-canvas/50 p-1"
							key={itemUid}
						>
							{item === undefined ? (
								<span
									className="px-2 text-sm text-muted"
									data-ui="StudioNoteMissingItem"
								>
									<Tx label="Unavailable item" /> · {itemUid}
								</span>
							) : (
								<Link
									from={studioEntry}
									className="flex min-w-0 items-center gap-2 pr-2 text-sm hover:text-accent"
									data-ui="StudioNoteItemLink"
									to="./items/$itemUid/detail/$sectionId"
									params={{
										projectId: project.projectId,
										itemUid: item.uid,
										sectionId: "notes",
									}}
								>
									<StudioItemThumbnail
										resourceUids={item.artwork.default}
										size="sm"
									/>
									<span className="truncate">{item.title || item.uid}</span>
								</Link>
							)}

							<Button
								data-action={`unlink item ${itemUid}`}
								className="size-8 min-h-0 shrink-0 border-0 bg-transparent p-0 text-muted shadow-none hover:text-danger"
								data-ui="StudioNoteUnlinkItem"
								disabled={disabled || requiredItemUid === itemUid}
								onClick={() => {
									if (disabled || requiredItemUid === itemUid) return;
									if (onChangeFn !== undefined)
										onChangeFn(itemUids.filter((uid) => uid !== itemUid));
									else onUnlinkFn?.(itemUid);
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
