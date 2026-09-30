import { useEffect, useRef, useState } from "react";
import { PointerDragThreshold } from "~/ui/constant/PointerDragThreshold";
import { createDemoBoardFx, type DemoBoard, type DemoBoardKind } from "../fx/createDemoBoardFx";
import { WebsiteRuntime } from "../../website-runtime/service/WebsiteRuntime";

export default function LiveBoard({ demo }: { readonly demo: DemoBoardKind }) {
	const hostRef = useRef<HTMLDivElement>(null);
	const [phase, setPhase] = useState<"loading" | "ready" | "failed">("loading");
	useEffect(() => {
		const host = hostRef.current;
		if (host === null) return;
		let cancelled = false;
		let board: DemoBoard | null = null;
		const failFn = () => {
			if (!cancelled) setPhase("failed");
		};
		void WebsiteRuntime.runPromise(
			createDemoBoardFx({
				host,
				onFailureFn: failFn,
				dragThreshold: PointerDragThreshold,
				demo,
			}),
		)
			.then((created) => {
				if (cancelled) return WebsiteRuntime.runPromise(created.closeFx);
				board = created;
				setPhase((current) => (current === "failed" ? current : "ready"));
			})
			.catch(failFn);
		return () => {
			cancelled = true;
			if (board !== null)
				void WebsiteRuntime.runPromise(board.closeFx).catch((cause) =>
					console.error("Demo Board failed to close.", cause),
				);
		};
	}, [
		demo,
	]);
	return (
		<div
			className="live-board"
			data-ui="LiveBoard"
			data-ui-phase={phase}
			onContextMenu={(event) => event.preventDefault()}
		>
			<div
				ref={hostRef}
				className="demo-board-host"
			/>
			{phase === "loading" && (
				<p className="demo-board-status">Getting your little world ready…</p>
			)}
			{phase === "failed" && (
				<p className="demo-board-status">
					This little world couldn’t start. Try restarting it.
				</p>
			)}
		</div>
	);
}
