import { ShieldAlert, ShieldCheck } from "lucide-react";

import type { ImageCatalogFilterSchema } from "~/image-authoring/schema/ImageCatalogFilterSchema";
import { useEditorImageDeleteController } from "~/image-authoring/ui/useEditorImageDeleteController";
import { EditorResourceUsageRow } from "~/resource-authoring/ui/EditorResourceUsageRow";
import { Mx } from "~/translation/ui/Mx";
import { Tx } from "~/translation/ui/Tx";
import { useTranslator } from "~/translation/ui/useTranslator";
import { Button } from "~/ui/ui/Button";
import { DangerButton } from "~/ui/ui/DangerButton";
import { Overlay } from "~/ui/ui/Overlay";
import { Status } from "~/ui/ui/Status";

/** Mirrors Artwork's guarded Delete tab for canonical Image resources. */
export const EditorImageDeleteSection = ({
	filter,
	query,
	resourceUid,
}: {
	readonly filter: ImageCatalogFilterSchema.Type;
	readonly query: string;
	readonly resourceUid: string;
}) => {
	const translator = useTranslator();
	const controller = useEditorImageDeleteController({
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
				data-ui="EditorImageDeleteSection"
			>
				<Status
					action={
						blocked ? undefined : (
							<DangerButton
								data-action="delete image"
								data-ui="EditorImageDeleteOpen"
								onClick={controller.openFn}
							>
								<Tx label="Delete image" />
							</DangerButton>
						)
					}
					dataUi="EditorImageDeleteState"
					description={
						blocked ? (
							`${controller.blockers.length} ${translator.textFn(controller.blockers.length === 1 ? "reference must be removed first." : "references must be removed first.")}`
						) : (
							<Mx label="Image delete available description" />
						)
					}
					icon={blocked ? ShieldAlert : ShieldCheck}
					size="large"
					title={translator.textFn(
						blocked ? "This image cannot be deleted yet" : "This image can be deleted",
					)}
					variant="flat"
				/>
				{blocked ? (
					<div
						className="ak-list grid gap-2"
						data-ui="EditorImageDeleteBlockers"
					>
						{controller.blockers.map((blocker) => (
							<EditorResourceUsageRow
								dataUi="EditorImageDeleteBlocker"
								key={blocker.path.join(".")}
								project={controller.project}
								title={`${translator.textFn("Project")} · ${translator.textFn("Image")}`}
								usage={blocker}
							/>
						))}
					</div>
				) : null}
			</section>
			{controller.confirming ? (
				<Overlay onCloseFn={controller.cancelFn}>
					<div
						className="w-full max-w-md rounded-2xl border border-line-strong bg-modal p-6 text-foreground shadow-2xl"
						data-ui="EditorImageDeleteDialog"
					>
						<h2 className="text-lg font-semibold">
							<Tx label="Delete image?" />
						</h2>
						<p className="mt-2 text-sm leading-6 text-muted">
							<Tx label="Delete image" />:{" "}
							<strong className="text-foreground">{title}</strong>
						</p>
						<div className="mt-3 rounded-lg border border-error-border bg-error-surface p-3 text-sm leading-6 text-error-foreground">
							<Mx label="Image delete confirmation warning" />
						</div>
						<p className="mt-2 text-xs text-subtle">
							<Tx label="Resource UID" />: {resourceUid}
						</p>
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
								<Tx label="Cancel" />
							</Button>
							<DangerButton
								data-action="confirm image deletion"
								disabled={controller.deleting}
								cursorIntent={controller.deleting ? "progress" : undefined}
								data-ui="EditorImageDeleteConfirm"
								onClick={() => void controller.confirmFn()}
							>
								<Tx label="Delete image" />
							</DangerButton>
						</div>
					</div>
				</Overlay>
			) : null}
		</>
	);
};
