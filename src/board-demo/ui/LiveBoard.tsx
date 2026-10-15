import type { WebsiteBoardSlot } from "~/site-playground/fn/readWebsiteTemplateFn";

/** The native Game viewport fills its frame; its web document owns control sizing. */
export default function LiveBoard({ demo }: { readonly demo: WebsiteBoardSlot }) {
	return (
		<div
			className="live-board"
			data-ui="LiveBoard"
		>
			<iframe
				src={`/board-demo/?board=${demo}`}
				title={`Play ${demo}`}
			/>
		</div>
	);
}
