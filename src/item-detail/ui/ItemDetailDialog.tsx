import { ModalStyle } from "~/ui/constant/ModalStyle";
import { motion } from "motion/react";
import { ViewTransition } from "react";
import "./item-detail-transitions.css";
import { X } from "lucide-react";

import { useCloseItemDetail } from "~/item-detail-frame/ui/useCloseItemDetail";
import { ItemDetailScene } from "~/item-detail/ui/ItemDetailScene";
import { useItemDetailFocus } from "~/item-detail/ui/useItemDetailFocus";
import { useItemDetailMotion } from "~/item-detail/ui/useItemDetailMotion";

const itemDetailTransition = {
	duration: 0.22,
	ease: [
		0.22,
		1,
		0.36,
		1,
	] as const,
};

export const ItemDetailDialog = ({ state }: useItemDetailMotion.Props) => {
	const closeItemDetailFn = useCloseItemDetail();
	const motionState = useItemDetailMotion({
		state,
	});
	const focus = useItemDetailFocus({
		phase: state.phase,
		origin: state.target.origin,
		restoreFocus: state.phase === "exiting" ? state.restoreFocus : true,
		focusKey: `${state.target.kind}:${state.target.kind === "runtime" ? state.target.itemId : state.target.itemUid}`,
	});
	const disabled = state.phase === "exiting";
	const transition =
		state.phase === "exiting"
			? {
					...itemDetailTransition,
					delay: state.exitDelayMs / 1000,
				}
			: itemDetailTransition;
	return (
		<ViewTransition
			update="serakki-item-detail"
			enter="none"
			exit="none"
		>
			<motion.div
				className={`absolute inset-0 z-[70] grid cursor-default place-items-center overflow-hidden ${ModalStyle.backdrop} p-[var(--ak-viewport-padding)] text-overlay-foreground`}
				data-ui="ItemDetailBackdrop"
				data-phase={state.phase}
				data-ui-cursor={disabled ? "default" : "back"}
				initial={{
					opacity: 0,
				}}
				animate={{
					opacity: motionState.backdropOpacity,
				}}
				transition={transition}
				onPointerDown={(event) => {
					if (event.target !== event.currentTarget || state.phase === "exiting") return;
					closeItemDetailFn();
				}}
			>
				<motion.div
					ref={focus.overlayRef}
					className={`${ModalStyle.panel} relative flex h-[90%] max-h-full w-[90%] max-w-full cursor-default flex-col overflow-hidden has-[[data-ui=ItemDetailPanel][data-ui-interface=default]]:w-[var(--ak-item-detail-default-modal-width)]`}
					data-ui="ItemDetailModal"
					onContextMenu={(event) => {
						event.preventDefault();
						event.stopPropagation();
						if (!disabled) closeItemDetailFn();
					}}
					data-target-kind={state.target.kind}
					data-runtime-id={
						state.target.kind === "runtime" ? state.target.itemId : undefined
					}
					data-item-uid={
						state.target.kind === "definition" ? state.target.itemUid : undefined
					}
					initial={{
						opacity: 0,
					}}
					animate={motionState.dialog}
					transition={transition}
					onAnimationComplete={motionState.completeMotionPhaseFn}
				>
					<button
						data-action="close item detail"
						type="button"
						className="absolute top-1 right-1 z-10 grid size-14 cursor-pointer place-items-center bg-transparent text-foreground opacity-60 transition-opacity hover:opacity-100 disabled:cursor-not-allowed"
						data-ui="ItemDetailCloseButton"
						disabled={disabled}
						onClick={() => closeItemDetailFn()}
					>
						<X className="size-10" />
					</button>
					<ItemDetailScene
						generation={state.generation}
						disabled={disabled}
						target={state.target}
					/>
				</motion.div>
			</motion.div>
		</ViewTransition>
	);
};
