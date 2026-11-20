import type { z } from "zod";
import { Pencil } from "lucide-react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioDraftConflictDialog } from "~studio/authoring-session/ui/StudioDraftConflictDialog";
import { StudioFormError } from "~studio/authoring-session/ui/StudioFormError";
import { StudioDeleteSection } from "~studio/authoring-shell/ui/StudioDeleteSection";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { StudioSectionNavigation } from "~studio/authoring-shell/ui/StudioSectionNavigation";
import { useStudioEditShortcut } from "~studio/authoring-shell/ui/useStudioEditShortcut";
import { PrimaryButtonLink } from "~/primitive/ui/PrimaryButtonLink";
import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { StudioCounterSections } from "~studio/counter-authoring/ui/StudioCounterSections";
import { useStudioCounterFormController } from "~studio/counter-authoring/ui/useStudioCounterFormController";
import { readCounterReferencesFn } from "~studio/counter-authoring/fn/readCounterReferencesFn";
import { StudioCounterReferences } from "~studio/counter-authoring/ui/StudioCounterReferences";
import type { CounterSchema } from "~/counter/schema/CounterSchema";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";

export const StudioCounterDelete = ({
	counter,
}: {
	readonly counter: z.infer<typeof CounterSchema>;
}) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const navigation = useStudioShellNavigation();
	const editActionRef = useStudioEditShortcut();
	const controller = useStudioCounterFormController({
		counterUid: counter.uid,
		counter,
		deleting: true,
	});
	const references = readCounterReferencesFn(project.config, counter.uid);
	const blockedCount = references.length;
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
				confirmation={{
					actionName: `confirm delete counter ${counter.uid}`,
					name: counter.title,
					disabled: controller.pending || controller.missing || !navigation.enabled,
					pending: controller.pending,
					onConfirmFn: () => void controller.deleteFn(),
				}}
			>
				{blockedCount === 0 ? undefined : <StudioCounterReferences references={references} />}
			</StudioDeleteSection>
		</StudioSectionPage>
	);
};
