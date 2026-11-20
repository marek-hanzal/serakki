import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Scrollable } from "~/primitive/ui/Scrollable";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";

/** Each exact recipe owns its initial strip position; live slot changes retain the player's scroll. */
export const ItemLineInputStrip = ({
	ownerItemId,
	productionUid,
	ruleDisabled,
	alignment,
	children,
}: {
	readonly ownerItemId: RuntimeIdSchema.Type;
	readonly productionUid: IdSchema.Type;
	readonly ruleDisabled: boolean;
	readonly alignment: "start" | "center";
	readonly children: ReactNode;
}) => {
	const viewportRef = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		const viewport = viewportRef.current;
		if (viewport === null) return;
		viewport.scrollLeft =
			alignment === "center"
				? Math.max(0, (viewport.scrollWidth - viewport.clientWidth) / 2)
				: 0;
		const wheelFn = (event: WheelEvent) => {
			if (Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
			const before = viewport.scrollLeft;
			viewport.scrollLeft += event.deltaY;
			if (viewport.scrollLeft !== before) event.preventDefault();
		};
		viewport.addEventListener("wheel", wheelFn, {
			passive: false,
		});
		return () => viewport.removeEventListener("wheel", wheelFn);
	}, [
		ownerItemId,
		productionUid,
		alignment,
	]);
	return (
		<Scrollable
			ref={viewportRef}
			axis="horizontal"
			fade="both"
			className="w-full px-3 pt-1 pb-3"
			{...readDataUiFn({
				dataUi: "ItemLineInputStrip",
				state: {
					cursor: ruleDisabled ? "not-allowed" : undefined,
				},
			})}
		>
			{children}
		</Scrollable>
	);
};
