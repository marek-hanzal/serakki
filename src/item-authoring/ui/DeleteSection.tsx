import { Markdown } from "~/ui/ui/Markdown";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { ArrowRight, ShieldAlert, ShieldCheck } from "lucide-react";
import type { readDeleteBlockersFn } from "~/item-authoring/fn/readDeleteBlockersFn";
import { ButtonLink } from "~/ui/ui/ButtonLink";
import { DangerButton } from "~/ui/ui/DangerButton";
import { Status } from "~/ui/ui/Status";
import { DeleteDialog } from "~/item-authoring/ui/DeleteDialog";
import { StudioItemThumbnail } from "~/authoring-form/ui/StudioItemThumbnail";
import { useDeleteController } from "~/item-authoring/ui/useDeleteController";
import { ProjectSections } from "~/project-authoring/constant/ProjectSections";
import { readProjectSectionForPathFn } from "~/project-authoring/fn/readProjectSectionForPathFn";

const DeleteBlockerLink = ({
	blocker,
	project,
}: {
	readonly blocker: readDeleteBlockersFn.Blocker;
	readonly project: ProjectPayloadSchema.Type;
}) => {
	const studioEntry = useStudioEntry();

	const owner =
		blocker.path[0] === "items" && typeof blocker.path[1] === "string"
			? project.config.itemById.get(blocker.path[1])
			: undefined;
	if (owner !== undefined) {
		return (
			<ButtonLink
				data-action={`open item ${owner.uid}`}
				from={studioEntry}
				to="./items/$itemUid/detail/$sectionId"
				params={{
					itemUid: owner.uid,
					projectId: project.projectId,
					sectionId: "delete",
				}}
				className="ak-list-row ak-list-row-interactive grid min-h-0 grid-cols-[auto_1fr_auto] items-center gap-4 p-4 text-left"
			>
				<StudioItemThumbnail
					materialUid={owner.artwork.materialUid}
					size="sm"
				/>
				<span className="min-w-0">
					<span className="block truncate text-sm font-semibold">
						{owner.title || owner.uid} · Delete
					</span>
					<span className="mt-1 block text-xs font-normal leading-5 text-muted">
						{blocker.message}
					</span>
				</span>
				<ArrowRight className="size-4 text-muted" />
			</ButtonLink>
		);
	}

	const space =
		blocker.path[0] === "spaces" && typeof blocker.path[1] === "number"
			? project.config.spaces?.[blocker.path[1]]
			: undefined;
	if (space !== undefined)
		return (
			<ButtonLink
				data-action={`open space ${space.uid}`}
				from={studioEntry}
				to="./spaces/$spaceUid/detail/$sectionId"
				params={{
					projectId: project.projectId,
					spaceUid: space.uid,
					sectionId: "general",
				}}
				className="ak-list-row ak-list-row-interactive flex justify-between gap-4 p-4 text-left"
			>
				<span>
					<span className="block font-semibold">{space.title}</span>
					<span className="text-sm text-muted">{blocker.message}</span>
				</span>
				<ArrowRight className="size-4" />
			</ButtonLink>
		);
	const ruleSet =
		blocker.path[0] === "ruleSets" && typeof blocker.path[1] === "number"
			? project.config.ruleSets[blocker.path[1]]
			: undefined;
	if (ruleSet !== undefined)
		return (
			<ButtonLink
				data-action={`open ruleset ${ruleSet.uid}`}
				from={studioEntry}
				to="./rulesets/$ruleSetUid/detail"
				params={{
					projectId: project.projectId,
					ruleSetUid: ruleSet.uid,
				}}
				className="ak-list-row ak-list-row-interactive flex justify-between gap-4 p-4 text-left"
			>
				<span>
					<span className="block font-semibold">RuleSet · {ruleSet.title}</span>
					<span className="text-sm text-muted">{blocker.message}</span>
				</span>
				<ArrowRight className="size-4" />
			</ButtonLink>
		);
	const sectionId = readProjectSectionForPathFn(blocker.path);
	const section = ProjectSections.find((candidate) => candidate.id === sectionId);
	return (
		<ButtonLink
			data-action={`edit project ${sectionId}`}
			from={studioEntry}
			to="./project/form/$sectionId"
			params={{
				projectId: project.projectId,
				sectionId,
			}}
			className="ak-list-row ak-list-row-interactive grid min-h-0 grid-cols-[1fr_auto] items-center gap-4 p-4 text-left"
		>
			<span className="min-w-0">
				<span className="block truncate text-sm font-semibold">
					Project · {section?.label ?? "Settings"}
				</span>
				<span className="mt-1 block text-xs font-normal leading-5 text-muted">
					{blocker.message}
				</span>
			</span>
			<ArrowRight className="size-4 text-muted" />
		</ButtonLink>
	);
};

interface DeleteSectionProps extends useDeleteController.Props {}

/** Explains item-delete eligibility and exposes the guarded destructive action. */
export const DeleteSection = ({ item }: DeleteSectionProps) => {
	const controller = useDeleteController({
		item,
	});
	const blocked = controller.blockers.length > 0;
	const blockedDescription =
		controller.forceImpact === undefined
			? "RuleSet references must be removed before this Item can be deleted. Force delete is unavailable."
			: `${controller.blockers.length} ${controller.blockers.length === 1 ? "use must be removed first." : "uses must be removed first."}`;
	return (
		<>
			<section
				className="grid gap-3"
				data-ui="StudioItemDeleteSection"
			>
				<Status
					dataUi="StudioItemDeleteState"
					size="large"
					icon={blocked ? ShieldAlert : ShieldCheck}
					title={blocked ? "This item cannot be deleted yet" : "This item can be deleted"}
					description={
						blocked ? (
							blockedDescription
						) : (
							<Markdown>
								{
									"Nothing in the saved project uses this item. It can be deleted without changing anything else.\n"
								}
							</Markdown>
						)
					}
					action={
						blocked ? (
							<DangerButton
								data-action="force delete item"
								data-ui="StudioItemForceDeleteOpen"
								disabled={controller.forceImpact === undefined}
								onClick={() => controller.openFn(true)}
							>
								Force delete…
							</DangerButton>
						) : (
							<DangerButton
								data-action="delete item"
								data-ui="StudioItemDeleteOpen"
								onClick={() => controller.openFn(false)}
							>
								Delete
							</DangerButton>
						)
					}
					variant="flat"
				/>
				{blocked ? (
					<div
						className="ak-list grid gap-2"
						data-ui="StudioItemDeleteBlockers"
					>
						{controller.blockers.map((blocker, index) => (
							<DeleteBlockerLink
								blocker={blocker}
								key={`${blocker.path.join(".")}:${index}`}
								project={controller.project}
							/>
						))}
					</div>
				) : null}
			</section>
			{controller.confirming === null || controller.forceImpact === undefined ? null : (
				<DeleteDialog
					error={controller.error}
					force={controller.confirming === "force"}
					impact={controller.forceImpact}
					item={item}
					pending={controller.deleting}
					project={controller.project}
					onCancelFn={controller.cancelFn}
					onConfirmFn={() => void controller.confirmFn()}
				/>
			)}
		</>
	);
};
