import { useDesktopViewport } from "~web/site-shell/ui/useDesktopViewport";
import { useNearViewportAdmission } from "~web/site-shell/ui/useNearViewportAdmission";
import { lazy, Suspense } from "react";
import type { useProductionDemoController } from "~web/production-demo/ui/useProductionDemoController";

const ProductionFrame = lazy(() => import("~web/production-demo/ui/ProductionFrame"));

/** The landing binds one authored root Item and opens its canonical production controls. */
export function ProductionDemo({ onStartFn }: useProductionDemoController.Props) {
	const desktop = useDesktopViewport();
	const { hostRef, admitted } = useNearViewportAdmission(desktop);
	const pending = (
		<div
			className="p-9 text-muted"
			data-nosnippet=""
		>
			Opening the workshop…
		</div>
	);
	let content = pending;
	if (admitted && desktop)
		content = (
			<Suspense fallback={pending}>
				<ProductionFrame onStartFn={onStartFn} />
			</Suspense>
		);
	return (
		<div
			ref={hostRef}
			className="mt-10 [--ak-control-min-height:6rem] [--ak-overlay:var(--color-ink)] max-[1280px]:hidden"
			data-ui="ProductionDemo"
		>
			<div
				data-ui="ProductionDemoFrame"
				className="h-[720px] overflow-hidden rounded-media bg-media text-paper"
			>
				{content}
			</div>
		</div>
	);
}
