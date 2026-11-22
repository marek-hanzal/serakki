import type { z } from "zod";
import { Pencil } from "lucide-react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { StudioSectionNavigation } from "~studio/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { useStudioEditShortcut } from "~studio/authoring-shell/ui/useStudioEditShortcut";
import { StudioCounterSections } from "~studio/counter-authoring/ui/StudioCounterSections";
import { readCounterReferencesFn } from "~studio/counter-authoring/fn/readCounterReferencesFn";
import { DiagnosticLocationRow } from "~studio/game-config-diagnostic/ui/DiagnosticLocationRow";
import type { CounterSchema } from "~/counter/schema/CounterSchema";
import { PrimaryButtonLink } from "~/primitive/ui/PrimaryButtonLink";

export const StudioCounterDetail = ({
	counter,
}: {
	readonly counter: z.infer<typeof CounterSchema>;
}) => {
	const project = useStudioProject();
	const navigation = useStudioShellNavigation();
	const editActionRef = useStudioEditShortcut();
	const references = readCounterReferencesFn(project.config, counter.uid);
	const params = {
		projectId: project.projectId,
		counterUid: counter.uid,
	};
	return (
		<StudioSectionPage
			header={
				<StudioSectionNavigation
					leading={
						<StudioHistoryBackButton
							to="/studio/$projectId/counters"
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
							disabled={!navigation.enabled}
							data-action={`edit counter ${counter.uid}`}
							ref={editActionRef}
							to="/studio/$projectId/counters/$counterUid/form"
							params={params}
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
					page="detail"
				/>
			}
		>
			<div
				className="grid gap-4"
				data-ui="StudioCounterDetail"
			>
				<h2 className="font-semibold">Used by</h2>
				{references.length === 0 ? (
					<p className="text-sm text-muted">No authored references.</p>
				) : (
					<div className="ak-list grid">
						{references.map((reference) => (
							<DiagnosticLocationRow
								dataUi="CounterReference"
								diagnostic={reference}
								key={reference.path.join(".")}
							/>
						))}
					</div>
				)}
			</div>
		</StudioSectionPage>
	);
};
