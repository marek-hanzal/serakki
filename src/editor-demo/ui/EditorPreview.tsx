import { Hydrate } from "@tanstack/react-start";
import { media } from "@tanstack/react-start/hydration";
import { desktopMediaQuery } from "~/ui/ui/useDesktopViewport";
import { EditorDemo } from "~/editor-demo/ui/EditorDemo";

export function EditorPreview() {
	return (
		<figure
			className="authoring-screen"
			data-ui="EditorPreview"
		>
			<Hydrate when={media(desktopMediaQuery)}>
				<EditorDemo />
			</Hydrate>
		</figure>
	);
}
