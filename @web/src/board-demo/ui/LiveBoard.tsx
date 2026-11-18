import type { websiteBoardSlots as WebsiteBoardSlot } from "~web/site-playground/constant/websiteBoardSlots";

/** The native Game viewport fills its frame; its web document owns control sizing. */
export default function LiveBoard({ demo }: { readonly demo: WebsiteBoardSlot }) {
	return (
		<div
			className="relative h-full overflow-hidden"
			data-ui="LiveBoard"
		>
			<iframe
				className="block size-full border-0"
				src={`/board-demo/?board=${demo}`}
				title={`Play ${demo}`}
			/>
		</div>
	);
}
