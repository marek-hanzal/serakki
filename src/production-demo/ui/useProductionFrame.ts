import { useEffect, useRef } from "react";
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
				typeof event.data === "object" &&
				event.data !== null &&
				event.data.type === "serakki:production-started"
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
