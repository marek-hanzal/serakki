import { useEffect, useRef } from "react";
import { isMatching } from "ts-pattern";
import type { useProductionDemoController } from "./useProductionDemoController";
/** Only this exact child document may report its successfully started canonical production job. */
export const useProductionFrame = ({ onStartFn }: useProductionDemoController.Props) => {
	const frameRef = useRef<HTMLIFrameElement>(null);
	useEffect(() => {
		const receiveFn = (event: MessageEvent) => {
			if (
				event.source !== frameRef.current?.contentWindow ||
				event.origin !== window.location.origin
			)
				return;
			if (
				isMatching(
					{
						type: "serakki:production-started",
					},
					event.data,
				)
			)
				onStartFn?.();
		};
		window.addEventListener("message", receiveFn);
		return () => window.removeEventListener("message", receiveFn);
	}, [
		onStartFn,
	]);
	return frameRef;
};
