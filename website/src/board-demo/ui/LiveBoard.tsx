import { useEffect, useRef, useState } from "react";
import { PointerDragThreshold } from "~/ui/constant/PointerDragThreshold";
import { createDemoBoardFx, type DemoBoard, type DemoBoardKind } from "../fx/createDemoBoardFx";
import { WebsiteRuntime } from "../../website-runtime/service/WebsiteRuntime";
import { BoardControls } from "./BoardControls";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { MainActivationIntent } from "~/tile-interaction/type/MainActivationIntent";

export default function LiveBoard({ demo }: { readonly demo: DemoBoardKind }) {
	const hostRef = useRef<HTMLDivElement>(null);
	const activationRef =
		useRef<(item: TileActorItem, intent: MainActivationIntent, origin: HTMLElement) => void>(
			undefined,
		);
	const [session, setSession] = useState<DemoBoard>();
	const [phase, setPhase] = useState<"loading" | "ready">("loading");
	const [failure, setFailure] = useState<Error | null>(null);
	useEffect(() => {
		const host = hostRef.current;
		if (host === null) return;
		let cancelled = false;
		let board: DemoBoard | null = null;
		const failFn = (cause?: unknown) => {
			if (!cancelled)
				setFailure(
					new Error("Demo Board failed.", {
						cause,
					}),
				);
		};
		void WebsiteRuntime.runPromise(
			createDemoBoardFx({
				host,
				onFailureFn: failFn,
				dragThreshold: PointerDragThreshold,
				demo,
				onActivateFn: (...args) => {
					if (!cancelled) activationRef.current?.(...args);
				},
			}),
		)
			.then((created) => {
				if (cancelled) return WebsiteRuntime.runPromise(created.closeFx);
				board = created;
				setSession(created);
				setPhase("ready");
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
	// The board-local boundary unmounts this owner, releasing even a failed live scene.
	if (failure !== null) throw failure;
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
			{session !== undefined && (
				<BoardControls
					key={demo}
					game={session.game}
					activationRef={activationRef}
				/>
			)}
			{phase === "loading" && (
				<div
					className="demo-board-status"
					data-nosnippet=""
				>
					The world is waking up…
				</div>
			)}
		</div>
	);
}
