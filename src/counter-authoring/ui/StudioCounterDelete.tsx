import { Pencil } from "lucide-react";
import { match } from "ts-pattern";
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
import { StudioCounterSections } from "~/counter-authoring/ui/StudioCounterSections";
import { useStudioCounterFormController } from "~/counter-authoring/ui/useStudioCounterFormController";
import { useStudioCounterReferences } from "~/counter-authoring/ui/useStudioCounterReferences";
import type { CounterSchema } from "~/counter/schema/CounterSchema";
import { GraphQueryResult } from "~/graph/ui/GraphQueryResult";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";

export const StudioCounterDelete = ({ counter }: { readonly counter: CounterSchema.Type }) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const navigation = useStudioShellNavigation();
	const editActionRef = useStudioEditShortcut();
	const controller = useStudioCounterFormController({
		counterUid: counter.uid,
		counter,
		deleting: true,
	});
	const references = useStudioCounterReferences(counter.uid);
	const blockedCount = match(references)
		.with(
			{
				status: "ready",
			},
			({ result }) => result.edges.length + (result.truncated ? 1 : 0),
		)
		.otherwise(() => 1);
	return (
		<StudioSectionPage
			header={
				<StudioSectionNavigation
					leading={
						<StudioHistoryBackButton
							from={studioEntry}
							to="./counters"
							params={{
								projectId: project.projectId,
							}}
						/>
					}
					title={
						<StudioSectionTitle
							section="Counter"
							name={counter.title}
						/>
					}
					action={
						<PrimaryButtonLink
							disabled={
								controller.pending || controller.missing || !navigation.enabled
							}
							data-action={`edit counter ${counter.uid}`}
							ref={editActionRef}
							from={studioEntry}
							to="./counters/$counterUid/form"
							params={{
								projectId: project.projectId,
								counterUid: counter.uid,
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
				<StudioCounterSections
					counterUid={counter.uid}
					disabled={controller.pending || controller.missing}
				/>
			}
		>
			<StudioDraftConflictDialog confirmation={controller.confirmation} />
			<StudioFormError error={controller.error} />
			<StudioDeleteSection
				dataUi="StudioCounterDelete"
				entity="counter"
				blockedCount={blockedCount}
				description={
					references.status !== "ready"
						? "Checking authored references before deletion."
						: undefined
				}
				confirmation={{
					actionName: `confirm delete counter ${counter.uid}`,
					name: counter.title,
					disabled: controller.pending || controller.missing || !navigation.enabled,
					pending: controller.pending,
					onConfirmFn: () => void controller.deleteFn(),
				}}
			>
				{blockedCount === 0 ? undefined : <GraphQueryResult state={references} />}
			</StudioDeleteSection>
		</StudioSectionPage>
	);
};
