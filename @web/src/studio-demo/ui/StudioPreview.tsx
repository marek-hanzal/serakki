import { StudioDemo } from "~web/studio-demo/ui/StudioDemo";

export function StudioPreview() {
	return (
		<figure
			className="relative z-[2] mt-[64px] mx-auto mb-0 w-[1120px] rotate-[-1deg] [&_[data-ui=StudioDemo]]:h-[717.5px] [&_[data-ui=StudioDemo]]:w-full [&_[data-ui=StudioDemo]]:overflow-hidden [&_[data-ui=StudioDemo]]:rounded-[12px] [&_[data-ui=StudioDemo]]:border [&_[data-ui=StudioDemo]]:border-border-dark [&_[data-ui=StudioDemo]]:bg-media [&_[data-ui=StudioDemo]]:shadow-[0_24px_60px_color-mix(in_srgb,var(--color-media)_40%,transparent)] [&_iframe]:block [&_iframe]:h-[820px] [&_iframe]:w-[1280px] [&_iframe]:origin-top-left [&_iframe]:scale-[0.875] [&_iframe]:border-0"
			data-ui="StudioPreview"
		>
			<StudioDemo />
		</figure>
	);
}
