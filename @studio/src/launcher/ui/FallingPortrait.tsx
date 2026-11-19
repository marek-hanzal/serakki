import { motion } from "motion/react";
import { useFallingPortraitMotion } from "~studio/launcher/ui/useFallingPortraitMotion";

/** Renders one stable portrait ball from the recycled About-page falling pool. */
export const FallingPortrait = ({
	active,
	containerRef,
	initialDelayMs,
	portraitUrls,
}: useFallingPortraitMotion.Props) => {
	const { appearance, controls } = useFallingPortraitMotion({
		active,
		containerRef,
		initialDelayMs,
		portraitUrls,
	});

	return (
		<motion.div
			animate={controls}
			className="absolute left-0 top-0 overflow-hidden rounded-full border-2 border-line-strong bg-surface-raised shadow-xl will-change-transform"
			data-ui="FallingPortrait"
			initial={{
				opacity: 0,
			}}
			style={{
				filter: `blur(${appearance.blurPx}px)`,
				height: appearance.sizePx,
				width: appearance.sizePx,
				zIndex: appearance.zIndex,
			}}
		>
			<img
				alt=""
				className="size-full object-cover"
				draggable={false}
				src={appearance.portraitUrl}
			/>
		</motion.div>
	);
};
