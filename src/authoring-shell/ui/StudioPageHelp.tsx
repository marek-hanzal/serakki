import type { ReactNode } from "react";

export namespace StudioPageHelp {
	export interface Content {
		readonly content: ReactNode;
		readonly title: ReactNode;
	}
}

import { CircleHelp, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { createPortal } from "react-dom";

import { LinkButton } from "~/ui/ui/LinkButton";
import { useOverlayFocus } from "~/ui/ui/useOverlayFocus";
import { useTranslator } from "~/translation/ui/useTranslator";
import { useStudioPageHelpController } from "~/authoring-shell/ui/useStudioPageHelpController";

const StudioPageHelpTransition = {
	duration: 0.18,
	ease: [
		0.22,
		1,
		0.36,
		1,
	] as const,
};

const StudioPageHelpDialog = ({
	content,
	title,
	onCloseFn,
	restoreFocusFn,
}: StudioPageHelp.Content & {
	readonly onCloseFn: () => void;
	readonly restoreFocusFn: () => void;
}) => {
	const focus = useOverlayFocus({
		onCloseFn,
		restoreFocusFn,
	});
	const translator = useTranslator();
	return (
		<motion.div
			animate={{
				opacity: 1,
			}}
			className="fixed inset-0 z-[100] grid place-items-center bg-overlay/95 p-[var(--ak-viewport-padding)]"
			data-ui="StudioPageHelpBackdrop"
			data-ui-overlay-layer="modal"
			ref={focus.overlayRef}
			tabIndex={-1}
			onKeyDown={focus.onKeyDownFn}
			exit={{
				opacity: 0,
			}}
			initial={{
				opacity: 0,
			}}
			onPointerDown={(event) => {
				if (event.currentTarget === event.target) onCloseFn();
			}}
			transition={StudioPageHelpTransition}
		>
			<motion.div
				animate={{
					opacity: 1,
				}}
				className="grid max-h-[calc(100dvh-3rem)] w-full max-w-3xl grid-rows-[auto_minmax(0,1fr)] rounded-2xl border border-line-strong bg-modal p-6 text-foreground shadow-2xl"
				data-ui="StudioPageHelpDialog"
				exit={{
					opacity: 0,
				}}
				initial={{
					opacity: 0,
				}}
				transition={StudioPageHelpTransition}
			>
				<div className="flex items-center gap-3">
					<CircleHelp className="size-6 shrink-0 text-accent" />
					<h2 className="text-lg font-semibold">{title}</h2>
					<LinkButton
						data-action="close page help"
						className="ml-auto inline-flex size-8 shrink-0 items-center justify-center no-underline"
						data-ui="StudioPageHelpClose"
						onClick={onCloseFn}
						title={translator.textFn("Close")}
					>
						<X className="size-5" />
					</LinkButton>
				</div>
				<div className="mt-4 grid min-h-0 gap-3 overflow-y-auto pr-1 text-sm leading-6 text-muted">
					{content}
				</div>
			</motion.div>
		</motion.div>
	);
};

/** Presents optional page-owned guidance from the shared Studio header. */
export const StudioPageHelp = ({ content, title }: StudioPageHelp.Content) => {
	const controller = useStudioPageHelpController();
	const translator = useTranslator();
	return (
		<>
			<LinkButton
				data-action="open page help"
				className="inline-flex size-9 items-center justify-center text-foreground no-underline hover:text-accent"
				data-ui="StudioPageHelpOpen"
				title={translator.textFn("Page help")}
				ref={controller.triggerRef}
				onClick={controller.openFn}
			>
				<CircleHelp className="size-5" />
			</LinkButton>
			{createPortal(
				<AnimatePresence>
					{controller.dialog === undefined ? null : (
						<StudioPageHelpDialog
							content={content}
							key={controller.dialog.key}
							title={title}
							onCloseFn={controller.dialog.closeFn}
							restoreFocusFn={controller.dialog.restoreFocusFn}
						/>
					)}
				</AnimatePresence>,
				document.body,
			)}
		</>
	);
};
