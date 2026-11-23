import { LauncherLogoUrl } from "~/launcher/constant/LauncherLogoUrl";

// The width bound sits on the fit-content wrapper: a percentage on the image would be cyclic and
// let the wrapper outgrow the artwork. The image then fills at most the wrapper and the height.
const compactBounds = {
	frame: "min(var(--ak-compact-logo-width), 100%)",
	height: "var(--ak-compact-logo-height)",
} as const;
const fullBounds = {
	frame: "min(var(--ak-full-logo-width), 100%)",
	height: "var(--ak-full-logo-height)",
} as const;
const launcherLogoArtworkViewTransitionName = "serakki-launcher-logo-artwork";
const launcherLogoShadowViewTransitionName = "serakki-launcher-logo-shadow";

interface LauncherLogoProps {
	readonly compact?: boolean;
}

/**
 * Renders the build's launcher logo at its intrinsic aspect ratio within the width/height bounds.
 * Intrinsic sizing relies on a decoded image: `StartupSplash` mounts it only after
 * `LauncherLogoReadyAtom`, and later launcher pages follow startup, which awaits `LauncherLogoAtom`.
 */
export const LauncherLogo = ({ compact = false }: LauncherLogoProps) => {
	const bounds = compact ? compactBounds : fullBounds;
	return (
		<div
			className="relative isolate block w-fit shrink-0"
			data-ui="LauncherLogo"
			style={{
				maxWidth: bounds.frame,
			}}
		>
			<div
				className="launcher-logo__shadow pointer-events-none absolute inset-x-[8%] bottom-[-4%] z-0 h-[28%] translate-y-[20%]"
				data-ui="LauncherLogoShadow"
				style={{
					viewTransitionName: launcherLogoShadowViewTransitionName,
				}}
			/>
			<img
				src={LauncherLogoUrl}
				alt="Serakki"
				className="relative z-10 block h-auto w-auto max-w-full"
				data-ui="LauncherLogoArtwork"
				draggable={false}
				style={{
					maxHeight: bounds.height,
					viewTransitionName: launcherLogoArtworkViewTransitionName,
				}}
			/>
		</div>
	);
};
