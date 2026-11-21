import { PrimaryButton } from "~/primitive/ui/PrimaryButton";
import { FailureScreen } from "~/primitive/ui/FailureScreen";

/** Remains usable after the replaced renderer's router and runtime have been disposed. */
export const SessionReplacedView = ({
	onCloseFn,
	onContinueFn,
}: {
	readonly onCloseFn?: () => void;
	readonly onContinueFn: () => void;
}) => (
	<FailureScreen
		dataUi="SessionReplacedPage"
		title="Serakki's already running elsewhere."
		description={
			<>
				<p>This one's off duty. Carry on in the other window, or take over here.</p>
				<p className="mt-3">
					Unsaved changes here are gone. Taking over stops the other window.
				</p>
			</>
		}
		action={
			<div className="flex flex-wrap justify-center gap-3">
				<PrimaryButton
					data-action="continue in this session"
					onClick={onContinueFn}
				>
					Continue here
				</PrimaryButton>
				{onCloseFn === undefined ? null : (
					<PrimaryButton
						data-action="close serakki"
						onClick={onCloseFn}
					>
						Close Serakki
					</PrimaryButton>
				)}
			</div>
		}
	/>
);
