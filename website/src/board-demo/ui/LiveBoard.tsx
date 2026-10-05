import type { WebsiteBoardSlot } from "../../playground/fn/readWebsiteTemplateFn";

/** The native Game viewport fills its frame; Item Detail owns its content scaling. */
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
