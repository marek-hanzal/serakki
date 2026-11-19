import { useAtomValue } from "@effect/atom-react";
import type { CSSProperties } from "react";
import { AnimatePresence, motion } from "motion/react";
import { LauncherHeroUrlAtom } from "~studio/launcher/atom/LauncherHeroUrlAtom";

const heroAspectRatio = "1535 / 1024";
const compactWidth = "var(--ak-compact-hero-width)";
const fullWidth = "var(--ak-full-hero-width)";
const launcherHeroArtworkViewTransitionName = "serakki-launcher-hero-artwork";
const launcherHeroShadowViewTransitionName = "serakki-launcher-hero-shadow";

interface LauncherHeroProps {
	readonly compact?: boolean;
	readonly style?: CSSProperties;
	readonly src?: string;
}

const HeroArtwork = ({
	compact = false,
	src,
	style,
}: LauncherHeroProps & {
	readonly src: string;
}) => {
	return (
		<div
			className="relative isolate block max-w-full shrink-0"
			data-ui="LauncherHero"
			style={{
				aspectRatio: heroAspectRatio,
				width: compact ? compactWidth : fullWidth,
				...style,
			}}
		>
			<div
				className="launcher-hero__shadow pointer-events-none absolute inset-x-[8%] bottom-[-4%] z-0 h-[28%] translate-y-[20%]"
				data-ui="LauncherHeroShadow"
				style={{
					viewTransitionName: launcherHeroShadowViewTransitionName,
				}}
			/>
			{/* One snapshot identity owns both image layers while the decoded replacement crossfades. */}
			<div
				className="absolute inset-0 z-10"
				data-ui="LauncherHeroArtwork"
				style={{
					viewTransitionName: launcherHeroArtworkViewTransitionName,
				}}
			>
				<AnimatePresence initial={false}>
					<motion.img
						key={src}
						src={src}
						alt="Serakki"
						className="absolute inset-0 size-full object-contain"
						data-ui="LauncherHeroImage"
						draggable={false}
						initial={{
							opacity: 0,
						}}
						animate={{
							opacity: 1,
						}}
						exit={{
							opacity: 0,
						}}
						transition={{
							duration: 0.5,
							ease: "easeInOut",
						}}
					/>
				</AnimatePresence>
			</div>
		</div>
	);
};

const LauncherOwnedHero = ({ compact, style }: LauncherHeroProps) => {
	const src = useAtomValue(LauncherHeroUrlAtom);
	return (
		<HeroArtwork
			compact={compact}
			src={src}
			style={style}
		/>
	);
};

/** Cold loading supplies its static URL while retaining the same geometry and transition identities. */
export const LauncherHero = ({ compact, src, style }: LauncherHeroProps) =>
	src === undefined ? (
		<LauncherOwnedHero
			compact={compact}
			style={style}
		/>
	) : (
		<HeroArtwork
			compact={compact}
			src={src}
			style={style}
		/>
	);
