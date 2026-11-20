import { ModalStyle } from "~/primitive/constant/ModalStyle";
import { Overlay } from "~studio/studio-control/ui/Overlay";
import { PrimaryButton } from "~/primitive/ui/PrimaryButton";

export const BrowserDirectoryPickerUnsupportedDialog = ({
	onCloseFn,
}: {
	readonly onCloseFn: () => void;
}) => (
	<Overlay onCloseFn={onCloseFn}>
		<div
			data-ui="BrowserDirectoryPickerUnsupportedDialog"
			className={`${ModalStyle.panel} w-full max-w-md p-[var(--ak-modal-padding)]`}
		>
			<h2 className="text-lg font-semibold">This browser can’t save folders.</h2>
			<p className="mt-2 text-sm leading-6 text-muted">Give it a go in Chrome or Edge.</p>
			<div className="mt-6 flex justify-end">
				<PrimaryButton
					data-action="close unsupported directory export"
					onClick={onCloseFn}
				>
					Close
				</PrimaryButton>
			</div>
		</div>
	</Overlay>
);
