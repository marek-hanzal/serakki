import { useDesktopViewport } from "../../viewport/ui/useDesktopViewport";
import { useNearViewportAdmission } from "../../viewport/ui/useNearViewportAdmission";
/** A separate document keeps the real Editor's runtime, routing and visual tokens inside its viewport. */
export function EditorDemo() {
	const desktop = useDesktopViewport();
	const { hostRef, admitted } = useNearViewportAdmission(desktop);
	return (
		<div
			ref={hostRef}
			className="editor-demo"
			data-ui="EditorDemo"
		>
			{desktop && admitted && (
				<iframe
					src="/editor-demo/"
					title="Try the Serakki Editor"
					loading="lazy"
					width="1280"
					height="820"
				/>
			)}
		</div>
	);
}
