import { useDesktopViewport } from "~web/site-shell/ui/useDesktopViewport";
import { useNearViewportAdmission } from "~web/site-shell/ui/useNearViewportAdmission";
import type { boardDemoSlots as BoardDemoSlot } from "~web/board-demo/constant/boardDemoSlots";

/** The native Game viewport fills its frame; its own document owns runtime, failure and control sizing. */
export function BoardDemo({
	demo,
	frameClassName,
}: {
	readonly demo: BoardDemoSlot;
	readonly frameClassName: string;
}) {
	const desktop = useDesktopViewport();
	const { hostRef, admitted } = useNearViewportAdmission(desktop);
	let content = (
		<div
			className="absolute inset-0 grid place-content-center bg-media text-paper"
			data-nosnippet=""
		>
			The world is waking up…
		</div>
	);
	if (admitted && desktop)
		content = (
			<iframe
				className="block size-full border-0"
				src={`/board-demo/?board=${demo}`}
				title={`Play ${demo}`}
			/>
		);
	return (
		<div
			ref={hostRef}
			className="max-[1280px]:hidden"
			data-ui="BoardDemo"
			data-ui-demo={demo}
		>
			<div
				data-ui="BoardDemoFrame"
				className={`relative overflow-hidden bg-media ${frameClassName}`}
			>
				{content}
			</div>
		</div>
	);
}
