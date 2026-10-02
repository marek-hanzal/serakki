import { useDesktopViewport } from "../../viewport/ui/useDesktopViewport";
import { useNearViewportAdmission } from "../../viewport/ui/useNearViewportAdmission";
import { websitePlayground } from "../../playground/config/websitePlayground";
import { readWebsiteBindingIssueFn } from "../../playground/fn/readWebsiteBindingIssueFn";
/** A separate document keeps the real Editor's runtime, routing and visual tokens inside its viewport. */
export function EditorDemo() {
	const desktop = useDesktopViewport();
	const { hostRef, admitted } = useNearViewportAdmission(desktop);
	const issue = readWebsiteBindingIssueFn(websitePlayground, {
		kind: "board",
		slot: "editor",
	});
	return (
		<div
			ref={hostRef}
			className="editor-demo"
			data-ui="EditorDemo"
		>
			{issue !== undefined ? (
				<p
					className="demo-board-status"
					data-ui="WebsiteBindingIssue"
				>
					{issue}
				</p>
			) : (
				desktop &&
				admitted && (
					<iframe
						src="/editor-demo/"
						title="Try the Serakki Editor"
						loading="lazy"
						width="1280"
						height="800"
					/>
				)
			)}
		</div>
	);
}
