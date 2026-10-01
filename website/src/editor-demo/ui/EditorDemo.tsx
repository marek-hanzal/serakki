/** A separate document keeps the real Editor's runtime, routing and visual tokens inside its viewport. */
export function EditorDemo() {
	return (
		<div
			className="editor-demo"
			data-ui="EditorDemo"
		>
			<iframe
				src="/editor-demo/"
				title="Try the Serakki Editor"
				loading="lazy"
				width="1280"
				height="800"
			/>
		</div>
	);
}
