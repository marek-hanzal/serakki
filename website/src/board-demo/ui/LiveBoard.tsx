import { useLayoutEffect, useRef, useState } from "react";
import type { WebsiteBoardSlot } from "../../playground/fn/readWebsiteTemplateFn";

const viewport = {
	width: 1120,
	height: 720,
};

/** Scale the complete native Game document; landing styles never enter it. */
export default function LiveBoard({ demo }: { readonly demo: WebsiteBoardSlot }) {
	const hostRef = useRef<HTMLDivElement>(null);
	const [scale, setScaleFn] = useState(1);
	useLayoutEffect(() => {
		const host = hostRef.current;
		if (host === null) return;
		const observer = new ResizeObserver(([entry]) => {
			if (entry === undefined) return;
			setScaleFn(
				Math.min(
					1,
					entry.contentRect.width / viewport.width,
					entry.contentRect.height / viewport.height,
				),
			);
		});
		observer.observe(host);
		return () => observer.disconnect();
	}, []);
	return (
		<div
			ref={hostRef}
			className="live-board"
			data-ui="LiveBoard"
		>
			<iframe
				src={`/board-demo/?board=${demo}`}
				title={`Play ${demo}`}
				width={viewport.width}
				height={viewport.height}
				style={{
					transform: `scale(${scale})`,
				}}
			/>
		</div>
	);
}
