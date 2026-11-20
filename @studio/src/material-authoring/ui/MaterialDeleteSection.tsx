import { CloudSun } from "lucide-react";
import { match } from "ts-pattern";
import { readMaterialUsagesFn } from "~/artwork-material/fn/readMaterialUsagesFn";
import { StudioItemThumbnail } from "~studio/authoring-form/ui/StudioItemThumbnail";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioDeleteSection } from "~studio/authoring-shell/ui/StudioDeleteSection";
import { StudioReferenceRow } from "~studio/authoring-shell/ui/StudioReferenceRow";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";

/** Material removal stays blocked while an Item Artwork or Atmosphere background assigns it. */
export const MaterialDeleteSection = ({
	materialUid,
	name,
	disabled,
	pending,
	onConfirmFn,
}: {
	readonly materialUid: number;
	readonly name: string;
	readonly disabled: boolean;
	readonly pending: boolean;
	readonly onConfirmFn: () => void;
}) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const blockers = readMaterialUsagesFn(project.config).filter(
		(usage) => usage.materialUid === materialUid,
	);
	return (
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
				actionName: `delete material ${materialUid}`,
				name,
				disabled,
				pending,
				onConfirmFn,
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
												from: studioEntry,
												to: "./items/$itemUid/detail/$sectionId",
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
											leading={<CloudSun className="size-5 text-accent" />}
											link={{
												"data-action": `open atmosphere ${ownerUid}`,
												from: studioEntry,
												to: "./atmospheres/$atmosphereUid/detail",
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
	);
};
