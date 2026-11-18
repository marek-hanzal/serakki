import { Pencil } from "lucide-react";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioDraftConflictDialog } from "~/authoring-session/ui/StudioDraftConflictDialog";
import { StudioFormError } from "~/authoring-session/ui/StudioFormError";
import { StudioDeleteSection } from "~/authoring-shell/ui/StudioDeleteSection";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionPage } from "~/authoring-shell/ui/StudioSectionPage";
import { StudioSectionNavigation } from "~/authoring-shell/ui/StudioSectionNavigation";
import { useStudioEditShortcut } from "~/authoring-shell/ui/useStudioEditShortcut";
import { PrimaryButtonLink } from "~/ui/ui/PrimaryButtonLink";
import { StudioSectionTitle } from "~/authoring-shell/ui/StudioSectionTitle";
import { useStudioShellNavigation } from "~/authoring-shell/ui/useStudioShellNavigation";
import { StudioGroupSections } from "~/group-authoring/ui/StudioGroupSections";
import { useStudioGroupFormController } from "~/group-authoring/ui/useStudioGroupFormController";
import { readGroupDeleteBlockersFn } from "~/group-authoring/fn/readGroupDeleteBlockersFn";
import type { GroupSchema } from "~/group/schema/GroupSchema";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";

export const StudioGroupDelete = ({ group }: { readonly group: GroupSchema.Type }) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const navigation = useStudioShellNavigation();
	const editActionRef = useStudioEditShortcut();
	const controller = useStudioGroupFormController({
		groupUid: group.uid,
		group,
		deleting: true,
	});
	const blockers = readGroupDeleteBlockersFn(project.config, group.uid);
	const blockedCount = blockers.length;
	return (
		<StudioSectionPage
			header={
				<StudioSectionNavigation
					leading={
						<StudioHistoryBackButton
							from={studioEntry}
							to="./groups"
							params={{
								projectId: project.projectId,
							}}
						/>
					}
					title={
						<StudioSectionTitle
							section="Group"
							name={group.title}
						/>
					}
					action={
						<PrimaryButtonLink
							disabled={
								controller.pending || controller.missing || !navigation.enabled
							}
							data-action={`edit group ${group.uid}`}
							ref={editActionRef}
							from={studioEntry}
							to="./groups/$groupUid/form"
							params={{
								projectId: project.projectId,
								groupUid: group.uid,
							}}
							className="h-10 min-h-10 gap-2 px-3 py-2 text-sm"
						>
							<Pencil className="size-4" />
							Edit
						</PrimaryButtonLink>
					}
				/>
			}
			secondaryNavigation={
				<StudioGroupSections
					groupUid={group.uid}
					disabled={controller.pending || controller.missing}
				/>
			}
		>
			<StudioDraftConflictDialog confirmation={controller.confirmation} />
			<StudioFormError error={controller.error} />
			<StudioDeleteSection
				dataUi="StudioGroupDelete"
				entity="group"
				blockedCount={blockedCount}
				description="Deleting this Group removes its membership from every Item. Change selectors that use this Group before deleting it."
				confirmation={{
					actionName: `confirm delete group ${group.uid}`,
					name: group.title,
					disabled: controller.pending || controller.missing || !navigation.enabled,
					pending: controller.pending,
					onConfirmFn: () => void controller.deleteFn(),
				}}
			>
				{blockedCount === 0 ? undefined : (
					<ul className="ak-list grid">
						{blockers.map((blocker) => (
							<li
								key={JSON.stringify(blocker.path)}
								className="ak-list-row grid gap-1 p-4"
							>
								<p className="text-sm">{blocker.message}</p>
								<code className="text-xs text-muted">{blocker.path.join(".")}</code>
							</li>
						))}
					</ul>
				)}
			</StudioDeleteSection>
		</StudioSectionPage>
	);
};
