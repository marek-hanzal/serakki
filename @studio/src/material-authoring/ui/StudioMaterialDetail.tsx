import { useNavigate } from "@tanstack/react-router";
import { Pencil } from "lucide-react";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import { FormSectionDivider } from "~studio/studio-control/ui/FormSectionDivider";
import { PrimaryButtonLink } from "~/primitive/ui/PrimaryButtonLink";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { StudioSectionBar } from "~studio/authoring-shell/ui/StudioSectionBar";
import { StudioSectionNavigation } from "~studio/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { StudioSectionShortcutNavigation } from "~studio/authoring-shell/ui/StudioSectionShortcutNavigation";
import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import { useStudioEditShortcut } from "~studio/authoring-shell/ui/useStudioEditShortcut";
import { useStudioFormNavigation } from "~studio/authoring-shell/ui/useStudioFormNavigation";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { MaterialSectionOptions } from "~studio/material-authoring/constant/MaterialSectionOptions";
import { MaterialDeleteSection } from "~studio/material-authoring/ui/MaterialDeleteSection";
import { MaterialHelp } from "~studio/material-authoring/ui/MaterialHelp";
import { MaterialMapPreviews } from "~studio/material-authoring/ui/MaterialMapPreviews";
import { MaterialPreview } from "~studio/material-authoring/ui/MaterialPreview";
import { MaterialSectionFacts } from "~studio/material-authoring/ui/MaterialSectionFacts";

/** Inspects the saved Material and opens its draft from the current section. */
export const StudioMaterialDetail = ({
	material,
	section,
}: {
	readonly material: MaterialSchema.Type;
	readonly section: (typeof MaterialSectionOptions)[number]["value"];
}) => {
	const { projectId } = useStudioProject();
	const navigation = useStudioShellNavigation();
	const navigate = useNavigate();
	const { canActFn } = useStudioFormNavigation({
		projectId,
		identity: JSON.stringify([
			"material-detail",
			material.uid,
		]),
	});
	const editActionRef = useStudioEditShortcut();
	const params = {
		projectId,
		materialUid: material.uid,
	};
	const openSectionFn = (section: (typeof MaterialSectionOptions)[number]["value"]) => {
		if (!canActFn()) return;
		void navigate({
			to: "/studio/$projectId/materials/$materialUid/detail",
			params,
			search: {
				section,
			},
			replace: true,
		});
	};
	return (
		<StudioSectionPage
			contentMode="viewport"
			contentClassName="px-6"
			header={
				<StudioSectionNavigation
					leading={
						<StudioHistoryBackButton
							to="/studio/$projectId/materials"
							params={{
								projectId,
							}}
						/>
					}
					title={
						<StudioSectionTitle
							section="Material"
							name={material.title}
						/>
					}
					action={
						section === "delete" ? undefined : (
							<PrimaryButtonLink
								data-action="edit material"
								to="/studio/$projectId/materials/$materialUid/form"
								params={params}
								search={{
									section,
								}}
								ref={editActionRef}
								onClick={(event) => {
									if (!canActFn()) event.preventDefault();
								}}
								className="h-10 min-h-10 gap-2 px-3 py-2 text-sm"
							>
								<Pencil className="size-4" />
								Edit
							</PrimaryButtonLink>
						)
					}
				/>
			}
			secondaryNavigation={
				<StudioSectionBar help={<StudioPageHelp {...MaterialHelp} />}>
					<StudioSectionShortcutNavigation
						dataUi="MaterialSection"
						value={section}
						onChangeFn={openSectionFn}
						enabled={navigation.enabled}
						options={MaterialSectionOptions}
					/>
				</StudioSectionBar>
			}
		>
			<div
				className="flex h-full min-h-0 min-w-0 flex-col gap-4 pt-6"
				data-ui="StudioMaterialDetail"
			>
				{section === "delete" ? (
					<MaterialDeleteSection material={material} />
				) : (
					<>
						<FormSectionDivider
							title={
								MaterialSectionOptions.find(({ value }) => value === section)
									?.label ?? "Material"
							}
						/>
						<MaterialPreview
							material={material}
							section={section}
							maps={
								<MaterialMapPreviews
									material={material}
									section={section}
								/>
							}
						>
							<MaterialSectionFacts
								material={material}
								section={section}
							/>
						</MaterialPreview>
					</>
				)}
			</div>
		</StudioSectionPage>
	);
};
