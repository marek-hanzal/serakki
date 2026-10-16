import { EditorDemo } from "~/editor-demo/ui/EditorDemo";

export function EditorPreview() {
	return (
		<figure
			className="authoring-screen"
			data-ui="EditorPreview"
		>
			<EditorDemo />
		</figure>
	);
}
