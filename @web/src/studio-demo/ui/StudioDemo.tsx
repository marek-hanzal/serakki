import { useDesktopViewport } from "~/ui/ui/useDesktopViewport";
import { useNearViewportAdmission } from "~/viewport/ui/useNearViewportAdmission";
/** A separate document keeps the real Studio's runtime, routing and visual tokens inside its viewport. */
export function StudioDemo() {
	const desktop = useDesktopViewport();
	const { hostRef, admitted } = useNearViewportAdmission(desktop);
	return (
		<div
			ref={hostRef}
			className="studio-demo"
			data-ui="StudioDemo"
		>
			{desktop && admitted && (
				<iframe
					src="/studio-demo/"
					title="Try the Serakki Studio"
					loading="lazy"
					width="1280"
					height="820"
				/>
			)}
		</div>
	);
}
