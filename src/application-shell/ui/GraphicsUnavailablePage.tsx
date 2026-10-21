import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { FailureScreen } from "~/ui/ui/FailureScreen";

interface GraphicsUnavailablePageProps {
	readonly onCloseFn?: () => void;
}

/** Terminal startup surface when Pixi has no supported GPU renderer. */
export const GraphicsUnavailablePage = ({ onCloseFn }: GraphicsUnavailablePageProps) => (
	<FailureScreen
		dataUi="GraphicsUnavailablePage"
		panelDataUi="GraphicsUnavailableAlert"
		title="Graphics unavailable"
		description="Serakki needs WebGL or WebGPU to run. Enable hardware acceleration or update your graphics driver, then restart Serakki."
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
