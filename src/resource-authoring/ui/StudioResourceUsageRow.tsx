import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { match } from "ts-pattern";

import type { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import { ProjectAvatarKeys } from "~/project-authoring/constant/ProjectAvatarKeys";
import type { ProjectSectionId } from "~/project-authoring/type/ProjectSectionId";

import { ButtonLink } from "~/ui/ui/ButtonLink";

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

	const content = (
		<>
			{leading}
			<span className="min-w-0 flex-1">
				<span className="block truncate text-sm font-semibold">
					{title ?? material?.title ?? usage.ownerLabel}
				</span>
				<span className="mt-1 block text-xs font-normal leading-5 text-muted">
					{detail ?? usage.roleLabel}
				</span>
			</span>
			{trailing}
			<ChevronRight className="size-5 shrink-0 text-subtle" />
		</>
	);
	const className =
		"ak-list-row ak-list-row-interactive flex min-h-0 min-w-0 items-center justify-start gap-4 p-4 text-left";
	if (material !== undefined)
		return (
			<ButtonLink
				data-action={`open material ${material.uid}`}
				from={studioEntry}
				to="./materials/$materialUid/detail"
				params={{
					projectId: project.projectId,
					materialUid: material.uid,
				}}
				className={className}
				data-ui={dataUi}
			>
				{content}
			</ButtonLink>
		);
	if (usage.owner === "item")
		return (
			<ButtonLink
				data-action={`open item ${usage.ownerUid}`}
				from={studioEntry}
				to="./items/$itemUid/detail/$sectionId"
				params={{
					itemUid: usage.ownerUid,
					projectId: project.projectId,
					sectionId: "identity",
				}}
				className={className}
				data-ui={dataUi}
			>
				{content}
			</ButtonLink>
		);

	const role = usage.path[1];
	const roleIndex = ProjectAvatarKeys.findIndex((key) => key === role);
	return (
		<ButtonLink
			data-action={`edit project resource ${usage.roleLabel.toLowerCase()}`}
			from={studioEntry}
			to="./project/form/$sectionId"
			params={{
				projectId: project.projectId,
				sectionId: match(usage.path[0])
					.returnType<ProjectSectionId>()
					.with("meta", "translations", () => "introduction")
					.otherwise(() => (role === "icon" ? "general" : "images")),
			}}
			search={
				roleIndex < 0
					? {}
					: {
							avatar: roleIndex,
						}
			}
			className={className}
			data-ui={dataUi}
		>
			{content}
		</ButtonLink>
	);
};
