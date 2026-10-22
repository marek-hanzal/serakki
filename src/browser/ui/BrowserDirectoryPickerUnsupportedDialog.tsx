import { Tx } from "~/translation/ui/Tx";
import { Overlay } from "~/ui/ui/Overlay";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";

export const BrowserDirectoryPickerUnsupportedDialog = ({
	onCloseFn,
}: {
	readonly onCloseFn: () => void;
}) => (
	<Overlay onCloseFn={onCloseFn}>
		<div
			data-ui="BrowserDirectoryPickerUnsupportedDialog"
			className="w-full max-w-md rounded-2xl border border-line-strong bg-modal p-6 text-foreground shadow-2xl"
		>
			<h2 className="text-lg font-semibold">
				<Tx label="This browser can’t save folders." />
			</h2>
			<p className="mt-2 text-sm leading-6 text-muted">
				<Tx label="Give it a go in Chrome or Edge." />
			</p>
			<div className="mt-6 flex justify-end">
				<PrimaryButton
					data-action="close unsupported directory export"
					onClick={onCloseFn}
				>
					<Tx label="Close" />
				</PrimaryButton>
			</div>
		</div>
	</Overlay>
);
