import { useEffect, useEffectEvent, useState } from "react";
import { flushSync } from "react-dom";

/** The focused input consumes vertical wheel steps before the surrounding panel scrolls. */
export const useStudioTimeWheel = (onStepFn: (text: string, minutes: number) => boolean) => {
	const [input, setInputFn] = useState<HTMLInputElement | null>(null);
	const stepFn = useEffectEvent(onStepFn);
	useEffect(() => {
		if (input === null) return;
		const wheelFn = (event: WheelEvent) => {
			if (input.disabled || input.ownerDocument.activeElement !== input) return;
			if (
				event.ctrlKey ||
				event.defaultPrevented ||
				!event.cancelable ||
				Math.abs(event.deltaY) <= Math.abs(event.deltaX)
			)
				return;
			// Wheel events may arrive before React paints the previous step.
			if (flushSync(() => stepFn(input.value, event.deltaY < 0 ? 5 : -5)))
				event.preventDefault();
		};
		input.addEventListener("wheel", wheelFn, {
			passive: false,
		});
		return () => input.removeEventListener("wheel", wheelFn);
	}, [
		input,
	]);
	return setInputFn;
};
