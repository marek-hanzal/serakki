import { Pencil } from "lucide-react";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionPage } from "~/authoring-shell/ui/StudioSectionPage";
import { StudioSectionNavigation } from "~/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionTitle } from "~/authoring-shell/ui/StudioSectionTitle";
import { useStudioShellNavigation } from "~/authoring-shell/ui/useStudioShellNavigation";
import { useStudioEditShortcut } from "~/authoring-shell/ui/useStudioEditShortcut";
import { StudioCounterSections } from "~/counter-authoring/ui/StudioCounterSections";
import { useStudioCounterReferences } from "~/counter-authoring/ui/useStudioCounterReferences";
import type { CounterSchema } from "~/counter/schema/CounterSchema";
import { GraphQueryResult } from "~/graph/ui/GraphQueryResult";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { PrimaryButtonLink } from "~/ui/ui/PrimaryButtonLink";

export const StudioCounterDetail = ({ counter }: { readonly counter: CounterSchema.Type }) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const navigation = useStudioShellNavigation();
	const editActionRef = useStudioEditShortcut();
	const references = useStudioCounterReferences(counter.uid);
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
							disabled={!navigation.enabled}
							data-action={`edit counter ${counter.uid}`}
							ref={editActionRef}
							from={studioEntry}
							to="./counters/$counterUid/form"
							params={params}
							className="h-10 min-h-10 gap-2 px-3 py-2 text-sm"
						>
							<Pencil className="size-4" />
							Edit
						</PrimaryButtonLink>
					}
				/>
			}
			secondaryNavigation={<StudioCounterSections counterUid={counter.uid} />}
		>
			<div
				className="grid gap-4"
				data-ui="StudioCounterDetail"
			>
				<h2 className="font-semibold">Used by</h2>
				<GraphQueryResult state={references} />
			</div>
		</StudioSectionPage>
	);
};
