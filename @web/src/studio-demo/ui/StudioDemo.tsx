import { useDesktopViewport } from "~web/site-shell/ui/useDesktopViewport";
import { useNearViewportAdmission } from "~web/site-shell/ui/useNearViewportAdmission";
/** A separate document keeps the real Studio's runtime, routing and visual tokens inside its viewport. */
export function StudioDemo() {
	const desktop = useDesktopViewport();
	const { hostRef, admitted } = useNearViewportAdmission(desktop);
	return (
		<figure
			className="relative z-[2] mt-[64px] mx-auto mb-0 w-[1120px] rotate-[-1deg]"
			data-ui="StudioDemo"
		>
			<div
				ref={hostRef}
				className="h-[717.5px] w-full overflow-hidden rounded-[12px] border border-border-dark bg-media shadow-[0_24px_60px_color-mix(in_srgb,var(--color-media)_40%,transparent)]"
				data-ui="StudioDemoFrame"
			>
				{desktop && admitted && (
					<iframe
						className="block h-[820px] w-[1280px] origin-top-left scale-[0.875] border-0"
						src="/studio-demo/"
						title="Try the Serakki Studio"
						loading="lazy"
						width="1280"
						height="820"
					/>
				)}
			</div>
		</figure>
	);
}
