import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { Overlay } from "~/ui/ui/Overlay";
import { useTranslator } from "~/translation/ui/useTranslator";
import { Tx } from "~/translation/ui/Tx";
import { Mx } from "~/translation/ui/Mx";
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
			className="w-full max-w-md rounded-2xl border border-line-strong bg-modal p-6 text-foreground shadow-2xl"
			data-ui="StudioArtworkDeleteDialog"
		>
			<h2 className="text-lg font-semibold">
				<Tx label="Delete artwork?" />
			</h2>
			<p className="mt-2 text-sm leading-6 text-muted">
				<Tx label="Delete artwork" />: <strong className="text-foreground">{title}</strong>
			</p>
			<div className="mt-3 rounded-lg border border-error-border bg-error-surface p-3 text-sm leading-6 text-error-foreground">
				<Mx label="Artwork delete confirmation warning" />
			</div>
			<p className="mt-2 text-xs text-subtle">
				<Tx label="Resource UID" />: {resourceUid}
			</p>
			<StudioArtworkDeleteError error={error} />
			<div className="mt-6 flex flex-wrap justify-end gap-2">
				<Button
					data-action="cancel artwork deletion"
					disabled={pending}
					onClick={onCancelFn}
				>
					<Tx label="Cancel" />
				</Button>
				<DangerButton
					data-action="confirm artwork deletion"
					disabled={pending}
					cursorIntent={pending ? "progress" : undefined}
					data-ui="StudioArtworkDeleteConfirm"
					onClick={onConfirmFn}
				>
					<Tx label="Delete artwork" />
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
	const translator = useTranslator();
	if (blocker.owner === "item") {
		const owner = project.config.itemById.get(blocker.ownerId);
		if (owner !== undefined)
			return (
				<StudioResourceUsageRow
					dataUi="StudioArtworkDeleteBlocker"
					leading={
						<StudioItemThumbnail
							resourceUids={owner.artwork.default}
							size="sm"
						/>
					}
					project={project}
					title={`${blocker.ownerLabel || blocker.ownerId} · ${translator.textFn("Artwork")}`}
					usage={blocker}
				/>
			);
	}
	return (
		<StudioResourceUsageRow
			dataUi="StudioArtworkDeleteBlocker"
			project={project}
			title={`${translator.textFn("Project")} · ${translator.textFn("Artwork")}`}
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
	const translator = useTranslator();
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
								<Tx label="Delete artwork" />
							</DangerButton>
						)
					}
					dataUi="StudioArtworkDeleteState"
					description={
						blocked ? (
							`${controller.blockers.length} ${translator.textFn(
								controller.blockers.length === 1
									? "reference must be removed first."
									: "references must be removed first.",
							)}`
						) : (
							<Mx label="Artwork delete available description" />
						)
					}
					icon={blocked ? ShieldAlert : ShieldCheck}
					size="large"
					title={translator.textFn(
						blocked
							? "This artwork cannot be deleted yet"
							: "This artwork can be deleted",
					)}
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
