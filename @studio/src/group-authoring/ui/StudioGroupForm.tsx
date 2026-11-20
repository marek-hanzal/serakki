import { Trash2 } from "lucide-react";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { GroupMembers } from "~studio/item-authoring/ui/GroupMembers";
import { StudioItemReferenceControl } from "~studio/authoring-form/ui/StudioItemReferenceControl";
import { createClientOnlyFn } from "@tanstack/react-start";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { StudioGroupSections } from "~studio/group-authoring/ui/StudioGroupSections";
import { useStudioGroupFormController } from "~studio/group-authoring/ui/useStudioGroupFormController";
import { StudioFormSectionPage } from "~studio/studio-control/ui/StudioFormSectionPage";
import { StudioTextControl } from "~studio/studio-control/ui/StudioTextControl";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";

export const StudioGroupForm = createClientOnlyFn((props: useStudioGroupFormController.Props) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const navigation = useStudioShellNavigation();
	const controller = useStudioGroupFormController(props);
	return (
		<StudioFormSectionPage
			draft={controller}
			title={
				<StudioSectionTitle
					section="Group"
					name={props.group?.title ?? "New"}
				/>
			}
			leading={
				<StudioHistoryBackButton
					from={studioEntry}
					to="./groups"
					params={{
						projectId: project.projectId,
					}}
				/>
			}
			secondaryNavigation={
				<StudioGroupSections
					groupUid={controller.groupUid}
					editing
					isNew={controller.isNew}
					disabled={controller.pending || controller.missing}
				/>
			}
		>
			<div
				className="grid gap-4"
				data-ui="StudioGroupForm"
			>
				<StudioTextControl
					label="Name"
					name="title"
					required
					value={controller.title}
					error={controller.titleError}
					readOnly={controller.pending || controller.missing || !navigation.enabled}
					onChangeFn={controller.setTitleFn}
				/>
				<fieldset
					disabled={controller.pending || controller.missing || !navigation.enabled}
					className="grid min-w-0 gap-4"
				>
					<h2 className="font-semibold">Members</h2>
					<GroupMembers
						items={controller.members}
						onRemoveFn={controller.removeMemberFn}
					/>
					{controller.missingMemberUids.length === 0 ? null : (
						<div className="ak-list grid">
							{controller.missingMemberUids.map((uid) => (
								<div
									key={uid}
									className="ak-list-row flex min-w-0 items-center gap-3 p-3"
								>
									<p className="min-w-0 flex-1 truncate text-sm text-danger">
										Missing Item: {uid}
									</p>
									<LinkButton
										data-action={`remove missing group member ${uid}`}
										title="Remove missing Item from group"
										onClick={() => controller.removeMemberFn(uid)}
										className="inline-flex size-8 shrink-0 items-center justify-center"
									>
										<Trash2 className="size-4" />
									</LinkButton>
								</div>
							))}
						</div>
					)}
					<StudioItemReferenceControl
						label="Add member"
						value={0}
						showSelectedPreview={false}
						includeItemFn={controller.includeItemFn}
						onChangeFn={controller.addMemberFn}
						emptyLabel="All Items already belong to this Group."
					/>
				</fieldset>
			</div>
		</StudioFormSectionPage>
	);
});
