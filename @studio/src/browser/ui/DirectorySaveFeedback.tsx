import { ArrowRight, Check, LoaderCircle, X } from "lucide-react";
import { motion } from "motion/react";
import type { ReactNode } from "react";
import { ModalStyle } from "~/primitive/constant/ModalStyle";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { Overlay } from "~studio/studio-control/ui/Overlay";
import { PrimaryButton } from "~/primitive/ui/PrimaryButton";
import { Status } from "~/primitive/ui/Status";
import { BrowserDirectoryPickerUnsupportedDialog } from "./BrowserDirectoryPickerUnsupportedDialog";
import type { useDirectorySaveController } from "./useDirectorySaveController";

interface DirectorySaveFeedbackProps {
	readonly state: useDirectorySaveController.State;
	readonly title: ReactNode;
	readonly successTitle: ReactNode;
	readonly successDescription: ReactNode;
	readonly successPending?: boolean;
	readonly onCancelFn: () => void;
	readonly onCloseFn: () => void;
}

/** Shared save progress and completion use the same product Status surface. */
export const DirectorySaveFeedback = ({
	state,
	title,
	successTitle,
	successDescription,
	successPending = false,
	onCancelFn,
	onCloseFn,
}: DirectorySaveFeedbackProps) => {
	if (state.type === "unsupported")
		return <BrowserDirectoryPickerUnsupportedDialog onCloseFn={onCloseFn} />;
	if (state.type === "success")
		return (
			<Overlay onCloseFn={onCloseFn}>
				<motion.div
					className={`${ModalStyle.panel} w-full max-w-xl`}
					initial={{
						opacity: 0,
						y: 8,
					}}
					animate={{
						opacity: 1,
						y: 0,
					}}
					transition={{
						duration: 0.2,
					}}
				>
					<Status
						dataUi="DirectorySaveSuccess"
						variant="flat"
						size="large"
						icon={Check}
						title={successTitle}
						description={successDescription}
						action={
							<PrimaryButton
								data-action="confirm directory save"
								className="gap-2"
								disabled={successPending}
								onClick={onCloseFn}
							>
								{successPending ? (
									<LoaderCircle className="size-4 animate-spin" />
								) : (
									<ArrowRight className="size-4" />
								)}
								{successPending ? "Finishing up…" : "Back to creating"}
							</PrimaryButton>
						}
					/>
				</motion.div>
			</Overlay>
		);
	if (state.type !== "running") return null;
	return (
		<Overlay onCloseFn={onCancelFn}>
			<div className={`${ModalStyle.panel} w-full max-w-xl`}>
				<Status
					dataUi="DirectorySaveProgress"
					variant="flat"
					size="large"
					icon={LoaderCircle}
					iconSpin
					iconTone="primary"
					title={title}
					description={
						<div className="mt-2 grid w-96 max-w-full gap-3">
							{state.progress.total === 0 ? null : (
								<>
									<div className="h-2 w-full overflow-hidden rounded-full border border-line bg-surface-raised/60">
										<motion.div
											className="size-full origin-left rounded-full bg-accent"
											initial={false}
											animate={{
												scaleX:
													state.progress.completed / state.progress.total,
											}}
											transition={{
												duration: 0.2,
												ease: "easeOut",
											}}
										/>
									</div>
									<p className="font-semibold tabular-nums text-accent">
										{state.progress.completed} / {state.progress.total}
									</p>
								</>
							)}
							<p className="min-h-5 truncate font-mono text-xs text-muted">
								{state.progress.file ?? "Rounding up your files…"}
							</p>
						</div>
					}
					action={
						<LinkButton
							data-action="cancel directory save"
							className="inline-flex items-center gap-2"
							onClick={onCancelFn}
						>
							<X className="size-4" />
							Cancel
						</LinkButton>
					}
				/>
			</div>
		</Overlay>
	);
};
