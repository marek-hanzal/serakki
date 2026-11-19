import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { useItemNotFoundDiagnostic } from "~studio/item-authoring/ui/useItemNotFoundDiagnostic";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionNavigation } from "~studio/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";

/** Presents one missing canonical item route without duplicating navigation chrome. */
export const NotFound = ({ uid }: { readonly uid: number }) => {
	const studioEntry = useStudioEntry();

	const project = useStudioProject();

	useItemNotFoundDiagnostic({
		project,
		uid,
	});
	return (
		<StudioSectionPage
			header={
				<StudioSectionNavigation
					leading={
						<StudioHistoryBackButton
							from={studioEntry}
							to="./items/list"
							params={{
								projectId: project.projectId,
							}}
						/>
					}
					title={
						<StudioSectionTitle
							section="Item"
							name={uid}
						/>
					}
				/>
			}
		>
			<section
				className="grid min-h-full place-items-center"
				data-ui="StudioItemNotFound"
			>
				<StudioRootCard className="max-w-lg gap-0 text-center">
					<h1 className="text-xl font-semibold">Item not found</h1>
					<p className="mt-2 text-sm text-muted">
						This Item could not be found. Return to the Item list and choose another
						one. {uid}
					</p>
				</StudioRootCard>
			</section>
		</StudioSectionPage>
	);
};
