import { useDesktopViewport } from "~web/site-shell/ui/useDesktopViewport";
import { useNearViewportAdmission } from "~web/site-shell/ui/useNearViewportAdmission";
import type { useProductionDemoController } from "~web/production-demo/ui/useProductionDemoController";
import { useProductionFrame } from "~web/production-demo/ui/useProductionFrame";

/** The landing binds one authored root Item and opens its canonical production controls in their own document. */
export function ProductionDemo({ onStartFn }: useProductionDemoController.Props) {
	const desktop = useDesktopViewport();
	const { hostRef, admitted } = useNearViewportAdmission(desktop);
	const frameRef = useProductionFrame({
		onStartFn,
	});
	let content = (
		<div
			className="p-9 text-muted"
			data-nosnippet=""
		>
			Opening the workshop…
		</div>
	);
	if (admitted && desktop)
		content = (
			<iframe
				ref={frameRef}
				src="/production-demo"
				title="Serakki production workshop"
				style={{
					width: "100%",
					height: "100%",
					border: 0,
				}}
			/>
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
