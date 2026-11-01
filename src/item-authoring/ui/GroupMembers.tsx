import { Pencil, X } from "lucide-react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { StudioItemThumbnail } from "~/authoring-form/ui/StudioItemThumbnail";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { ButtonLink } from "~/ui/ui/ButtonLink";
import { LinkButton } from "~/ui/ui/LinkButton";

/** Shows distinct authored members and routes to their exact Item definitions. */
export const GroupMembers = ({
	items,
	onRemoveFn,
}: {
	readonly items: readonly ItemSchema.Type[];
	readonly onRemoveFn?: (itemUid: string) => void;
}) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	return (
		<div
			className="grid gap-2"
			data-ui="ItemGroupMembers"
		>
			{items.length === 0 ? (
				<p className="text-sm text-muted">
					No other Item definitions belong to this group.
				</p>
			) : null}
			{items.map((member) => (
				<div
					key={member.uid}
					className="flex items-center gap-3 rounded-lg border border-control-border bg-surface p-3"
				>
					<StudioItemThumbnail
						materialUid={member.artwork.materialUid}
						size="sm"
					/>
					<span className="min-w-0 flex-1 truncate text-sm font-semibold">
						{member.title}
					</span>
					<ButtonLink
						data-action={`edit group member ${member.uid}`}
						from={studioEntry}
						to="./items/$itemUid/form/$sectionId"
						params={{
							projectId: project.projectId,
							itemUid: member.uid,
							sectionId: "identity",
						}}
						className="min-h-0 gap-2 px-3 py-2 text-sm"
					>
						<Pencil className="size-4" /> Edit
					</ButtonLink>
					{onRemoveFn === undefined ? null : (
						<LinkButton
							data-action={`remove group member ${member.uid}`}
							onClick={() => onRemoveFn(member.uid)}
							className="gap-1 text-sm"
						>
							<X className="size-4" /> Remove
						</LinkButton>
					)}
				</div>
			))}
		</div>
	);
};
