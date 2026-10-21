import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { useItemNotFoundDiagnostic } from "~/item-authoring/ui/useItemNotFoundDiagnostic";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionNavigation } from "~/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionPage } from "~/authoring-shell/ui/StudioSectionPage";
import { useTranslator } from "~/translation/ui/useTranslator";

/** Presents one missing canonical item route without duplicating navigation chrome. */
export const NotFound = ({ uid }: { readonly uid: string }) => {
	const studioEntry = useStudioEntry();

	const project = useStudioProject();
	const translator = useTranslator();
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
					title={<h1 className="truncate text-xl font-semibold">{uid}</h1>}
				/>
			}
		>
			<section
				className="grid min-h-full place-items-center"
				data-ui="StudioItemNotFound"
			>
				<StudioRootCard className="max-w-lg gap-0 text-center">
					<h1 className="text-xl font-semibold">{translator.textFn("Item not found")}</h1>
					<p className="mt-2 text-sm text-muted">
						{translator.textFn("No saved item has this UID.")} {uid}
					</p>
				</StudioRootCard>
			</section>
		</StudioSectionPage>
	);
};
