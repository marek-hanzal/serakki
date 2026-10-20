import { Button } from "~/ui/ui/Button";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { Canvas } from "~/ui/ui/Canvas";

/** Remains usable after the replaced renderer's router and runtime have been disposed. */
export const SessionReplacedView = ({
	onCloseFn,
	onContinueFn,
}: {
	readonly onCloseFn?: () => void;
	readonly onContinueFn: () => void;
}) => (
	<Canvas>
		<main
			className="grid h-full place-items-center p-[var(--ak-viewport-padding)]"
			data-ui="SessionReplacedPage"
		>
			<section className="grid w-full max-w-lg gap-4 rounded-2xl bg-surface p-[var(--ak-panel-padding)] text-center shadow-2xl">
				<h1 className="text-xl font-semibold">Serakki's already running elsewhere.</h1>
				<p className="text-sm text-muted">
					This one's off duty. Carry on in the other window, or take over here.
				</p>
				<p className="text-sm text-muted">
					Unsaved changes here are gone. Taking over stops the other window.
				</p>
				<PrimaryButton
					data-action="continue in this session"
					onClick={onContinueFn}
				>
					Continue here
				</PrimaryButton>
				{onCloseFn === undefined ? null : (
					<Button
						data-action="close serakki"
						onClick={onCloseFn}
					>
						Close Serakki
					</Button>
				)}
			</section>
		</main>
	</Canvas>
);
