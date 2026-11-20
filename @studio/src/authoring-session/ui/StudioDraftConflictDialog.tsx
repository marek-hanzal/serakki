import { ModalStyle } from "~/primitive/constant/ModalStyle";
import { Save, X } from "lucide-react";

import type { useStudioDraftSession } from "~studio/authoring-session/ui/useStudioDraftSession";
import { PrimaryButton } from "~/primitive/ui/PrimaryButton";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { Overlay } from "~studio/studio-control/ui/Overlay";

/** Confirms an exact fresh write snapshot above an optional pending leave decision. */
export const StudioDraftConflictDialog = ({
	confirmation,
}: {
	readonly confirmation?: useStudioDraftSession.Confirmation;
}) =>
	confirmation === undefined ? null : (
		<Overlay
			layer="confirmation"
			onCloseFn={confirmation.cancelFn}
		>
			<div
				data-ui="StudioDraftConflictDialog"
				className={`${ModalStyle.panel} w-full max-w-md p-[var(--ak-modal-padding)]`}
			>
				<h2 className="text-lg font-semibold">Changes were saved while you were editing</h2>
				<p className="mt-2 text-sm leading-6 text-muted">
					Save your draft over the current version? Changes to the same settings or entry
					may be overwritten. Other entries will be kept.
				</p>
				<div className="mt-6 flex items-center justify-between gap-4">
					<LinkButton
						data-action="cancel saving draft"
						className="inline-flex items-center gap-1.5"
						onClick={confirmation.cancelFn}
					>
						<X className="size-4" />
						Cancel
					</LinkButton>
					<PrimaryButton
						data-action="save draft"
						className="gap-1.5"
						onClick={confirmation.saveFn}
					>
						<Save className="size-4" />
						Save
					</PrimaryButton>
				</div>
			</div>
		</Overlay>
	);
