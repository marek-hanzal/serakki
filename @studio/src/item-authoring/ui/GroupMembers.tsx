import { ArrowRight, Trash2 } from "lucide-react";
import { match, P } from "ts-pattern";
import { StudioItemThumbnail } from "~studio/authoring-form/ui/StudioItemThumbnail";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useGroupMembersController } from "~studio/item-authoring/ui/useGroupMembersController";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { ButtonLink } from "~studio/studio-control/ui/ButtonLink";
import { LinkButton } from "~/primitive/ui/LinkButton";

interface GroupMembersProps extends useGroupMembersController.Props {
	readonly onRemoveFn?: (itemUid: number) => void;
}

/** Member rows navigate to Item detail; their sibling removal action belongs to the editing Group. */
export const GroupMembers = ({ items, onRemoveFn }: GroupMembersProps) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const { hostRef, virtualized, rows, height, measureRowFn } = useGroupMembersController({
		items,
	});
	return (
		<div
			ref={hostRef}
			className="min-w-0 data-[ui-virtual=true]:max-h-[min(30rem,60dvh)] data-[ui-virtual=true]:overflow-y-auto data-[ui-virtual=true]:overscroll-contain"
			{...readDataUiFn({
				dataUi: "ItemGroupMembers",
				state: {
					virtual: virtualized,
				},
			})}
		>
			{items.length === 0 ? (
				<p className="text-sm text-muted">No Item definitions belong to this group.</p>
			) : null}
			<div
				className="ak-list relative grid min-w-0"
				style={
					virtualized
						? {
								height,
							}
						: undefined
				}
			>
				{(virtualized
					? rows
					: items.map((_, index) => ({
							index,
						}))
				).map((row) => {
					const member = items[row.index];
					if (member === undefined) return null;
					return (
						<div
							key={member.uid}
							ref={virtualized ? measureRowFn : undefined}
							data-index={row.index}
							className="ak-list-row ak-list-row-interactive flex min-w-0 items-center data-[ui-virtual=true]:absolute data-[ui-virtual=true]:top-0 data-[ui-virtual=true]:left-0 data-[ui-virtual=true]:w-full"
							style={match(row)
								.with(
									{
										start: P.select(P.number),
									},
									(start) => ({
										transform: `translateY(${start}px)`,
									}),
								)
								.otherwise(() => undefined)}
							{...readDataUiFn({
								dataUi: "ItemGroupMember",
								state: {
									virtual: virtualized,
								},
							})}
						>
							<ButtonLink
								data-action={`open group member ${member.uid}`}
								from={studioEntry}
								to="./items/$itemUid/detail/$sectionId"
								params={{
									projectId: project.projectId,
									itemUid: member.uid,
									sectionId: "identity",
								}}
								className="static flex min-h-0 min-w-0 flex-1 items-center justify-start gap-3 rounded-none border-0 bg-transparent p-3 text-left shadow-none hover:bg-transparent active:bg-transparent after:absolute after:inset-0 after:content-['']"
							>
								<StudioItemThumbnail
									materialUid={member.artwork.materialUid}
									size="sm"
								/>
								<span className="min-w-0 flex-1 truncate text-sm font-semibold">
									{member.title}
								</span>
								<ArrowRight className="size-4 shrink-0 text-muted" />
							</ButtonLink>
							{onRemoveFn === undefined ? null : (
								<LinkButton
									data-action={`remove group member ${member.uid}`}
									title={`Remove ${member.title} from group`}
									onClick={() => onRemoveFn(member.uid)}
									className="relative z-10 mr-3 inline-flex size-8 shrink-0 items-center justify-center"
								>
									<Trash2 className="size-4" />
								</LinkButton>
							)}
						</div>
					);
				})}
			</div>
		</div>
	);
};
