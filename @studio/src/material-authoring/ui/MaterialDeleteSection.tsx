import { CloudSun } from "lucide-react";
import { match } from "ts-pattern";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import { readMaterialUsagesFn } from "~studio/artwork-material/fn/readMaterialUsagesFn";
import { StudioItemThumbnail } from "~studio/authoring-form/ui/StudioItemThumbnail";
import { StudioDraftConflictDialog } from "~studio/authoring-session/ui/StudioDraftConflictDialog";
import { StudioFormError } from "~studio/authoring-session/ui/StudioFormError";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioDeleteSection } from "~studio/authoring-shell/ui/StudioDeleteSection";
import { StudioReferenceRow } from "~studio/authoring-shell/ui/StudioReferenceRow";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { useStudioMaterialFormController } from "~studio/material-authoring/ui/useStudioMaterialFormController";

/** Deletes the saved Material from its View; Item Artwork and Atmosphere background assignments block it. */
export const MaterialDeleteSection = ({ material }: { readonly material: MaterialSchema.Type }) => {
	const project = useStudioProject();
	const navigation = useStudioShellNavigation();
	const controller = useStudioMaterialFormController({
		materialUid: material.uid,
		material,
		section: "delete",
	});
	const blockers = readMaterialUsagesFn(project.config).filter(
		(usage) => usage.materialUid === material.uid,
	);
	return (
		<>
			<StudioDraftConflictDialog confirmation={controller.confirmation} />
			<StudioFormError error={controller.error} />
			<StudioDeleteSection
				dataUi="MaterialDeleteSection"
				entity="material"
				blockedCount={blockers.length}
				description={
					blockers.length > 0
						? "Change these Item or Atmosphere background assignments first."
						: "The Material definition will be removed. Its Artwork stays in the project library."
				}
				confirmation={{
					actionName: `delete material ${material.uid}`,
					name: material.title || String(material.uid),
					disabled: controller.pending || controller.missing || !navigation.enabled,
					pending: controller.pending,
					onConfirmFn: () => void controller.deleteFn(),
				}}
			>
				{blockers.length === 0
					? undefined
					: blockers.map((usage) =>
							match(usage)
								.with(
									{
										kind: "item",
									},
									({ path, ownerUid, title }) => {
										const item = project.config.itemById.get(ownerUid);
										return (
											<StudioReferenceRow
												key={path.join(":")}
												title={title}
												detail="Artwork"
												leading={
													item === undefined ? undefined : (
														<StudioItemThumbnail
															materialUid={item.artwork.materialUid}
															size="sm"
														/>
													)
												}
												link={{
													"data-action": `open item ${ownerUid} artwork`,
													to: "/studio/$projectId/items/$itemUid/detail/$sectionId",
													params: {
														projectId: project.projectId,
														itemUid: ownerUid,
														sectionId: "artwork",
													},
												}}
											/>
										);
									},
								)
								.with(
									{
										kind: "atmosphere",
									},
									({ path, ownerUid }) => {
										const atmosphere = project.config.atmospheres.find(
											({ uid }) => uid === ownerUid,
										);
										const index = path[4];
										const phase =
											typeof index === "number"
												? atmosphere?.lighting.phases[index]
												: undefined;
										return (
											<StudioReferenceRow
												key={path.join(":")}
												title={atmosphere?.title ?? ownerUid}
												detail={
													phase === undefined
														? "Background"
														: `${phase.title} · Background`
												}
												leading={
													<CloudSun className="size-5 text-accent" />
												}
												link={{
													"data-action": `open atmosphere ${ownerUid}`,
													to: "/studio/$projectId/atmospheres/$atmosphereUid/detail",
													params: {
														projectId: project.projectId,
														atmosphereUid: ownerUid,
													},
												}}
											/>
										);
									},
								)
								.exhaustive(),
						)}
			</StudioDeleteSection>
		</>
	);
};
