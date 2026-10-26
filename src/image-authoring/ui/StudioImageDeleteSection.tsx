import { ModalStyle } from "~/ui/constant/ModalStyle";
import { Markdown } from "~/ui/ui/Markdown";
import { ShieldAlert, ShieldCheck } from "lucide-react";

import type { ImageCatalogFilterSchema } from "~/image-authoring/schema/ImageCatalogFilterSchema";
import { useStudioImageDeleteController } from "~/image-authoring/ui/useStudioImageDeleteController";
import { StudioResourceUsageRow } from "~/resource-authoring/ui/StudioResourceUsageRow";
import { Button } from "~/ui/ui/Button";
import { DangerButton } from "~/ui/ui/DangerButton";
import { Overlay } from "~/ui/ui/Overlay";
import { Status } from "~/ui/ui/Status";

/** Mirrors Artwork's guarded Delete tab for canonical Image resources. */
export const StudioImageDeleteSection = ({
	filter,
	query,
	resourceUid,
}: {
	readonly filter: ImageCatalogFilterSchema.Type;
	readonly query: string;
	readonly resourceUid: string;
}) => {
	const controller = useStudioImageDeleteController({
		filter,
		query,
		resourceUid,
	});
	const blocked = controller.blockers.length > 0;
	const title =
		controller.project.resources.find((resource) => resource.uid === resourceUid)?.title ??
		resourceUid;
	return (
		<>
			<section
				className="grid gap-3"
				data-ui="StudioImageDeleteSection"
			>
				<Status
					action={
						blocked ? undefined : (
							<DangerButton
								data-action="delete image"
								data-ui="StudioImageDeleteOpen"
								onClick={controller.openFn}
							>
								Delete image
							</DangerButton>
						)
					}
					dataUi="StudioImageDeleteState"
					description={
						blocked ? (
							`${controller.blockers.length} ${controller.blockers.length === 1 ? "use must be removed first." : "uses must be removed first."}`
						) : (
							<Markdown>
								{
									"This Image has no Hero or About avatar assignments. Deleting it removes its AVIF and title metadata."
								}
							</Markdown>
						)
					}
					icon={blocked ? ShieldAlert : ShieldCheck}
					size="large"
					title={
						blocked ? "This image cannot be deleted yet" : "This image can be deleted"
					}
					variant="flat"
				/>
				{blocked ? (
					<div
						className="ak-list grid gap-2"
						data-ui="StudioImageDeleteBlockers"
					>
						{controller.blockers.map((blocker) => (
							<StudioResourceUsageRow
								dataUi="StudioImageDeleteBlocker"
								key={blocker.path.join(".")}
								project={controller.project}
								title="Project · Image"
								usage={blocker}
							/>
						))}
					</div>
				) : null}
			</section>
			{controller.confirming ? (
				<Overlay onCloseFn={controller.cancelFn}>
					<div
						className={`${ModalStyle.panel} w-full max-w-md p-[var(--ak-modal-padding)]`}
						data-ui="StudioImageDeleteDialog"
					>
						<h2 className="text-lg font-semibold">Delete image?</h2>
						<p className="mt-2 text-sm leading-6 text-muted">
							Delete image: <strong className="text-foreground">{title}</strong>
						</p>
						<div className="mt-3 rounded-lg border border-error-border bg-error-surface p-3 text-sm leading-6 text-error-foreground">
							<Markdown>
								{
									"The AVIF and title metadata will be permanently deleted. This cannot be undone."
								}
							</Markdown>
						</div>
						<p className="mt-2 text-xs text-subtle">Resource UID: {resourceUid}</p>
						{controller.error === undefined ? null : (
							<p className="mt-3 rounded-lg border border-error-border bg-error-surface p-3 text-sm text-error-foreground">
								{controller.error instanceof Error
									? controller.error.message
									: String(controller.error)}
							</p>
						)}
						<div className="mt-6 flex flex-wrap justify-end gap-2">
							<Button
								data-action="cancel image deletion"
								disabled={controller.deleting}
								onClick={controller.cancelFn}
							>
								Cancel
							</Button>
							<DangerButton
								data-action="confirm image deletion"
								disabled={controller.deleting}
								cursorIntent={controller.deleting ? "progress" : undefined}
								data-ui="StudioImageDeleteConfirm"
								onClick={() => void controller.confirmFn()}
							>
								Delete image
							</DangerButton>
						</div>
					</div>
				</Overlay>
			) : null}
		</>
	);
};
