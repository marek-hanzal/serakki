import { AnimatePresence, motion } from "motion/react";
import type { PropsWithChildren } from "react";
import { StudioPanelControls } from "~studio/studio-control/ui/StudioPanelControls";

/**
 * Swaps the disabled status and enabled fields within the same Studio panel. The old side has no
 * exit animation and `popLayout` takes it out of layout before paint, so the new side fades in at
 * its final position.
 */
export const StudioCapabilityTransition = ({
	enabled,
	children,
}: PropsWithChildren<{
	readonly enabled: boolean;
}>) => (
	<AnimatePresence
		initial={false}
		mode="popLayout"
	>
		{children === null ? null : (
			<motion.div
				key={enabled ? "enabled" : "disabled"}
				initial={{
					opacity: 0,
					y: 6,
				}}
				animate={{
					opacity: 1,
					y: 0,
				}}
				transition={{
					duration: 0.18,
				}}
			>
				<StudioPanelControls className="min-w-0 border-0 p-0">
					{children}
				</StudioPanelControls>
			</motion.div>
		)}
	</AnimatePresence>
);
