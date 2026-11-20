import type { z } from "zod";
import { useMemo } from "react";
import { Tags, Trash2 } from "lucide-react";
import type { GroupSchema } from "~/group/schema/GroupSchema";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { StudioSearchCombobox } from "~studio/studio-control/ui/StudioSearchCombobox";
import { ButtonLink } from "~studio/studio-control/ui/ButtonLink";
import { LinkButton } from "~/primitive/ui/LinkButton";

/** This Item chooses existing Group identities; Group creation and peer membership have their own workspace. */
export const GroupMembershipControl = ({
	groups,
	knownGroups,
	onChangeFn,
	error,
}: {
	readonly groups: readonly number[];
	readonly knownGroups: readonly z.infer<typeof GroupSchema>[];
	readonly onChangeFn: (groups: number[]) => void;
	readonly error?: string;
}) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const options = useMemo(
		() =>
			knownGroups
				.filter(({ uid }) => !groups.includes(uid))
				.map(({ uid, title }) => ({
					id: uid,
					label: title,
					terms: [
						uid,
						title,
					],
				})),
		[
			groups,
			knownGroups,
		],
	);
	return (
		<div
			className="grid gap-3"
			data-ui="ItemGroupMembershipControl"
		>
			<StudioSearchCombobox
				key={JSON.stringify(groups)}
				label="Groups"
				description="Choose the Groups this Item belongs to. Create Groups and manage other members in Game → Groups."
				emptyLabel="No available Groups"
				emptyIcon={Tags}
				emptyDescription="Create a Group in Game → Groups, then return here to join it."
				error={error}
				options={options}
				value={0}
				onChangeFn={(groupUid) => {
					if (groupUid !== 0 && !groups.includes(groupUid))
						onChangeFn([
							...groups,
							groupUid,
						]);
				}}
				renderPreviewFn={() => <Tags className="size-5 shrink-0 text-accent" />}
			/>
			<ul className="ak-list grid gap-2">
				{groups.map((groupUid) => (
					<li
						key={groupUid}
						className="ak-list-row relative flex items-center gap-3"
					>
						<ButtonLink
							data-action={`open group ${groupUid}`}
							from={studioEntry}
							to="./groups/$groupUid/detail"
							params={{
								projectId: project.projectId,
								groupUid,
							}}
							className="ak-list-row-interactive flex min-w-0 flex-1 justify-start gap-3 p-3 text-left"
						>
							<Tags className="size-4 shrink-0 text-accent" />
							<span className="truncate">
								{knownGroups.find(({ uid }) => uid === groupUid)?.title ??
									"Missing Group"}
							</span>
						</ButtonLink>
						<LinkButton
							data-action={`remove item group ${groupUid}`}
							title="Leave Group"
							className="mr-3 inline-flex size-9 shrink-0 items-center justify-center"
							onClick={() => onChangeFn(groups.filter((uid) => uid !== groupUid))}
						>
							<Trash2 className="size-4" />
						</LinkButton>
					</li>
				))}
			</ul>
		</div>
	);
};
