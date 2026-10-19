import { EditorDemo } from "~/editor-demo/ui/EditorDemo";

export function EditorPreview() {
	return (
		<figure
			className="relative z-[2] mt-[64px] mx-auto mb-0 w-[1120px] rotate-[-1deg] [&_[data-ui=EditorDemo]]:h-[717.5px] [&_[data-ui=EditorDemo]]:w-full [&_[data-ui=EditorDemo]]:overflow-hidden [&_[data-ui=EditorDemo]]:rounded-[12px] [&_[data-ui=EditorDemo]]:border [&_[data-ui=EditorDemo]]:border-border-dark [&_[data-ui=EditorDemo]]:bg-media [&_[data-ui=EditorDemo]]:shadow-[0_24px_60px_color-mix(in_srgb,var(--color-media)_40%,transparent)] [&_iframe]:block [&_iframe]:h-[820px] [&_iframe]:w-[1280px] [&_iframe]:origin-top-left [&_iframe]:scale-[0.875] [&_iframe]:border-0"
			data-ui="EditorPreview"
		>
			<EditorDemo />
		</figure>
	);
}
