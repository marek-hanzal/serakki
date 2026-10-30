import { ModalStyle } from "~/ui/constant/ModalStyle";
import { Markdown } from "~/ui/ui/Markdown";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { Overlay } from "~/ui/ui/Overlay";
import { ShieldAlert, ShieldCheck } from "lucide-react";

import type { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import { Button } from "~/ui/ui/Button";
import { DangerButton } from "~/ui/ui/DangerButton";
import { StudioItemThumbnail } from "~/authoring-form/ui/StudioItemThumbnail";
import { useStudioArtworkDeleteController } from "~/artwork-authoring/ui/useStudioArtworkDeleteController";
import { StudioResourceUsageRow } from "~/resource-authoring/ui/StudioResourceUsageRow";
import { Status } from "~/ui/ui/Status";

const StudioArtworkDeleteError = ({ error }: { readonly error: unknown }) =>
	error === undefined ? null : (
		<p className="mt-3 rounded-lg border border-error-border bg-error-surface p-3 text-sm text-error-foreground">
			{error instanceof Error ? error.message : String(error)}
		</p>
	);

const StudioArtworkDeleteDialog = ({
	error,
	pending,
	resourceUid,
	title,
	onCancelFn,
	onConfirmFn,
}: {
	readonly error: unknown;
	readonly pending: boolean;
	readonly resourceUid: string;
	readonly title: string;
	readonly onCancelFn: () => void;
	readonly onConfirmFn: () => void;
}) => (
	<Overlay
		onCloseFn={() => {
			if (!pending) onCancelFn();
		}}
	>
		<div
			className={`${ModalStyle.panel} w-full max-w-md p-[var(--ak-modal-padding)]`}
			data-ui="StudioArtworkDeleteDialog"
		>
			<h2 className="text-lg font-semibold">Delete artwork?</h2>
			<p className="mt-2 text-sm leading-6 text-muted">
				Delete artwork: <strong className="text-foreground">{title}</strong>
			</p>
			<div className="mt-3 rounded-lg border border-error-border bg-error-surface p-3 text-sm leading-6 text-error-foreground">
				<Markdown>{"This Artwork will be permanently removed from your project."}</Markdown>
			</div>
			<p className="mt-2 text-xs text-subtle">Resource UID: {resourceUid}</p>
			<StudioArtworkDeleteError error={error} />
			<div className="mt-6 flex flex-wrap justify-end gap-2">
				<Button
					data-action="cancel artwork deletion"
					disabled={pending}
					onClick={onCancelFn}
				>
					Cancel
				</Button>
				<DangerButton
					data-action="confirm artwork deletion"
					disabled={pending}
					cursorIntent={pending ? "progress" : undefined}
					data-ui="StudioArtworkDeleteConfirm"
					onClick={onConfirmFn}
				>
					Delete artwork
				</DangerButton>
			</div>
		</div>
	</Overlay>
);

const StudioArtworkDeleteBlockerLink = ({
	blocker,
	project,
}: {
	readonly blocker: readGameResourceUsagesFn.Usage;
	readonly project: ProjectPayloadSchema.Type;
}) => {
	if (blocker.owner === "item") {
		const owner = project.config.itemById.get(blocker.ownerId);
		if (owner !== undefined)
			return (
				<StudioResourceUsageRow
					dataUi="StudioArtworkDeleteBlocker"
					leading={
						<StudioItemThumbnail
							materialUid={owner.artwork.materialUid}
							size="sm"
						/>
					}
					project={project}
					title={`${blocker.ownerLabel || blocker.ownerId} · Artwork`}
					usage={blocker}
				/>
			);
	}
	return (
		<StudioResourceUsageRow
			dataUi="StudioArtworkDeleteBlocker"
			project={project}
			title={blocker.path[0] === "materials" ? undefined : "Project · Artwork"}
			usage={blocker}
		/>
	);
};

interface StudioArtworkDeleteSectionProps extends useStudioArtworkDeleteController.Props {}

/** Explains artwork-delete eligibility and exposes the guarded destructive action. */
export const StudioArtworkDeleteSection = ({
	filter,
	query,
	resourceUid,
}: StudioArtworkDeleteSectionProps) => {
	const controller = useStudioArtworkDeleteController({
		filter,
		query,
		resourceUid,
	});
	const blocked = controller.blockers.length > 0;
	return (
		<>
			<section
				className="grid gap-3"
				data-ui="StudioArtworkDeleteSection"
			>
				<Status
					action={
						blocked ? undefined : (
							<DangerButton
								data-action="delete artwork"
								data-ui="StudioArtworkDeleteOpen"
								onClick={controller.openFn}
							>
								Delete artwork
							</DangerButton>
						)
					}
					dataUi="StudioArtworkDeleteState"
					description={
						blocked ? (
							`${controller.blockers.length} ${
								controller.blockers.length === 1
									? "use must be removed first."
									: "uses must be removed first."
							}`
						) : (
							<Markdown>
								{
									"Nothing in the saved project uses this Artwork. It can be deleted."
								}
							</Markdown>
						)
					}
					icon={blocked ? ShieldAlert : ShieldCheck}
					size="large"
					title={
						blocked
							? "This artwork cannot be deleted yet"
							: "This artwork can be deleted"
					}
					variant="flat"
				/>

				{blocked ? (
					<div
						className="ak-list grid gap-2"
						data-ui="StudioArtworkDeleteBlockers"
					>
						{controller.blockers.map((blocker) => (
							<StudioArtworkDeleteBlockerLink
								blocker={blocker}
								key={blocker.path.join(".")}
								project={controller.project}
							/>
						))}
					</div>
				) : null}
			</section>
			{controller.confirming ? (
				<StudioArtworkDeleteDialog
					error={controller.error}
					pending={controller.deleting}
					resourceUid={resourceUid}
					title={
						controller.project.resources.find(
							(resource) => resource.uid === resourceUid,
						)?.title ?? resourceUid
					}
					onCancelFn={controller.cancelFn}
					onConfirmFn={() => void controller.confirmFn()}
				/>
			) : null}
		</>
	);
};
