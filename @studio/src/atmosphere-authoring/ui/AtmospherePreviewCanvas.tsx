import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { useAtmospherePreviewController } from "~studio/atmosphere-authoring/ui/useAtmospherePreviewController";

/** The one preview viewport: a Space keeps its tall Board frame; the fixed sample is a 16:9 frame. */
export const AtmospherePreviewCanvas = (props: useAtmospherePreviewController.Props) => {
	const { hostRef, status } = useAtmospherePreviewController(props);
	return (
		<div
			className="relative overflow-hidden rounded-xl border border-line bg-canvas data-[ui-space=false]:aspect-video data-[ui-space=true]:h-[min(65dvh,48rem)] data-[ui-space=true]:min-h-80"
			{...readDataUiFn({
				dataUi: "AtmospherePreviewViewport",
				state: {
					space: props.space !== undefined,
					status,
				},
			})}
		>
			<div
				ref={hostRef}
				className="pointer-events-none absolute inset-0"
			/>
			{status === "ready" ? null : (
				<p className="absolute inset-0 grid place-items-center bg-canvas text-sm text-muted">
					{status === "loading" ? "Loading preview…" : "Preview unavailable"}
				</p>
			)}
		</div>
	);
};
