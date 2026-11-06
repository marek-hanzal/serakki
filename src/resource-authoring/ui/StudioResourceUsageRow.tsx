import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { ReactNode } from "react";
import { match } from "ts-pattern";

import type { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import { ProjectAvatarKeys } from "~/project-authoring/constant/ProjectAvatarKeys";
import type { ProjectSectionId } from "~/project-authoring/type/ProjectSectionId";

import { StudioReferenceRow } from "~/authoring-shell/ui/StudioReferenceRow";

/** Owns the common row behavior and destinations for one saved resource usage. */
export const StudioResourceUsageRow = ({
	dataUi,
	detail,
	leading,
	project,
	title,
	trailing,
	usage,
}: {
	readonly dataUi: string;
	readonly detail?: ReactNode;
	readonly leading?: ReactNode;
	readonly project: ProjectPayloadSchema.Type;
	readonly title?: ReactNode;
	readonly trailing?: ReactNode;
	readonly usage: readGameResourceUsagesFn.Usage;
}) => {
	const studioEntry = useStudioEntry();
	const material =
		usage.path[0] === "materials" && typeof usage.path[1] === "number"
			? project.config.materials[usage.path[1]]
			: undefined;

	const row = {
		dataUi,
		detail: detail ?? usage.roleLabel,
		leading,
		title: title ?? material?.title ?? usage.ownerLabel,
		trailing,
	};
	if (material !== undefined)
		return (
			<StudioReferenceRow
				{...row}
				link={{
					"data-action": `open material ${material.uid}`,
					from: studioEntry,
					to: "./materials/$materialUid/detail",
					params: {
						projectId: project.projectId,
						materialUid: material.uid,
					},
				}}
			/>
		);
	if (usage.owner === "item")
		return (
			<StudioReferenceRow
				{...row}
				link={{
					"data-action": `open item ${usage.ownerUid}`,
					from: studioEntry,
					to: "./items/$itemUid/detail/$sectionId",
					params: {
						itemUid: usage.ownerUid,
						projectId: project.projectId,
						sectionId: "identity",
					},
				}}
			/>
		);

	const role = usage.path[1];
	const roleIndex = ProjectAvatarKeys.findIndex((key) => key === role);
	return (
		<StudioReferenceRow
			{...row}
			link={{
				"data-action": `edit project resource ${usage.roleLabel.toLowerCase()}`,
				from: studioEntry,
				to: "./project/form/$sectionId",
				params: {
					projectId: project.projectId,
					sectionId: match(usage.path[0])
						.returnType<ProjectSectionId>()
						.with("meta", "translations", () => "introduction")
						.otherwise(() => (role === "icon" ? "general" : "images")),
				},
				search:
					roleIndex < 0
						? {}
						: {
								avatar: roleIndex,
							},
			}}
		/>
	);
};
