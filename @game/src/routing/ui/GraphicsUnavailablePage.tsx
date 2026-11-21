import { PrimaryButton } from "~/primitive/ui/PrimaryButton";
import { FailureScreen } from "~/primitive/ui/FailureScreen";

interface GraphicsUnavailablePageProps {
	readonly onCloseFn?: () => void;
}

/** Terminal startup surface when the required WebGPU renderer is unavailable. */
export const GraphicsUnavailablePage = ({ onCloseFn }: GraphicsUnavailablePageProps) => (
	<FailureScreen
		dataUi="GraphicsUnavailablePage"
		panelDataUi="GraphicsUnavailableAlert"
		title="Graphics unavailable"
		description="Serakki needs WebGPU to run. Enable hardware acceleration or update your graphics driver, then restart Serakki."
		action={
			onCloseFn === undefined ? undefined : (
				<PrimaryButton
					data-action="close serakki"
					onClick={onCloseFn}
				>
					Close Serakki
				</PrimaryButton>
			)
		}
	/>
);
