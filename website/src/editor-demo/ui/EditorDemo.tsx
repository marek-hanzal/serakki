import { useDesktopViewport } from "../../viewport/ui/useDesktopViewport";
/** A separate document keeps the real Editor's runtime, routing and visual tokens inside its viewport. */
export function EditorDemo() {
	const desktop = useDesktopViewport();
	return (
		<div
			className="editor-demo"
			data-ui="EditorDemo"
		>
			{desktop && (
				<iframe
					src="/editor-demo/"
					title="Try the Serakki Editor"
					loading="lazy"
					width="1280"
					height="800"
				/>
			)}
		</div>
	);
}
