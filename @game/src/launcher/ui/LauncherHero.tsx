import { LauncherHeroAsset } from "~/launcher/constant/LauncherHeroAsset";

const heroAspectRatio = "1535 / 1024";
const compactWidth = "var(--ak-compact-hero-width)";
const fullWidth = "var(--ak-full-hero-width)";
const launcherHeroArtworkViewTransitionName = "serakki-launcher-hero-artwork";
const launcherHeroShadowViewTransitionName = "serakki-launcher-hero-shadow";

interface LauncherHeroProps {
	readonly compact?: boolean;
}

/** Renders the bundled launcher Hero with stable geometry and transition identities. */
export const LauncherHero = ({ compact = false }: LauncherHeroProps) => {
	return (
		<div
			className="relative isolate block max-w-full shrink-0"
			data-ui="LauncherHero"
			style={{
				aspectRatio: heroAspectRatio,
				width: compact ? compactWidth : fullWidth,
			}}
		>
			<div
				className="launcher-hero__shadow pointer-events-none absolute inset-x-[8%] bottom-[-4%] z-0 h-[28%] translate-y-[20%]"
				data-ui="LauncherHeroShadow"
				style={{
					viewTransitionName: launcherHeroShadowViewTransitionName,
				}}
			/>
			<img
				src={LauncherHeroAsset.url}
				alt="Serakki"
				className="absolute inset-0 z-10 size-full object-contain"
				data-ui="LauncherHeroArtwork"
				draggable={false}
				style={{
					viewTransitionName: launcherHeroArtworkViewTransitionName,
				}}
			/>
		</div>
	);
};
