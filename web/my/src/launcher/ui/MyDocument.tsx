import { useEffect, useRef } from "react";
import { Effect } from "effect";
import { useDesktopViewport } from "~/ui/ui/useDesktopViewport";
import { MobileMy } from "./MobileMy";

interface MyDocumentProps {
	readonly mountFx: (element: HTMLElement) => Effect.Effect<void, unknown>;
}

/** Viewport retirement interrupts authentication and closes the admitted desktop Scope. */
const DesktopMyDocument = ({ mountFx }: MyDocumentProps) => {
	const elementRef = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const element = elementRef.current;
		if (element === null) return;
		const controller = new AbortController();
		void Effect.runPromise(mountFx(element), {
			signal: controller.signal,
		}).catch((cause) => {
			if (!controller.signal.aborted) console.error("My could not open.", cause);
		});
		return () => controller.abort();
	}, [
		mountFx,
	]);
	return (
		<div
			ref={elementRef}
			className="size-full"
			data-ui="DesktopMyDocument"
		/>
	);
};

/** Mobile never acquires authentication or a hidden desktop application. */
export const MyDocument = ({ mountFx }: MyDocumentProps) => {
	const desktop = useDesktopViewport();
	return desktop ? <DesktopMyDocument mountFx={mountFx} /> : <MobileMy />;
};
