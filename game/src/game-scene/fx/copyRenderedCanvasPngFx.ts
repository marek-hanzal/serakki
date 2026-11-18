import { Effect } from "effect";

/** Copies the rendered viewport before compositing or scene teardown can clear its source pixels. */
export const copyRenderedCanvasPngFx = Effect.fn("copyRenderedCanvasPngFx")(
	({
		canvas,
		width,
		height,
	}: {
		readonly canvas: HTMLCanvasElement;
		readonly width: number;
		readonly height: number;
	}) =>
		Effect.tryPromise({
			try: () =>
				new Promise<string>((resolveFn, rejectFn) => {
					const copy = document.createElement("canvas");
					const resolution = Math.min(1, 1920 / Math.max(width, height));
					copy.width = Math.max(1, Math.round(width * resolution));
					copy.height = Math.max(1, Math.round(height * resolution));
					const context = copy.getContext("2d");
					if (context === null)
						throw new Error("The Board capture canvas is unavailable.");
					// The copy is synchronous; only encoding may outlive the scene or another frame.
					context.drawImage(canvas, 0, 0, copy.width, copy.height);
					copy.toBlob((blob) => {
						if (blob === null) {
							rejectFn(new Error("The Board canvas could not be encoded as PNG."));
							return;
						}
						const reader = new FileReader();
						reader.onerror = () =>
							rejectFn(reader.error ?? new Error("The Board PNG could not be read."));
						reader.onload = () => {
							if (typeof reader.result === "string") resolveFn(reader.result);
							else rejectFn(new Error("The Board PNG did not produce a data URL."));
						};
						reader.readAsDataURL(blob);
					}, "image/png");
				}),
			catch: (cause) => cause,
		}),
);
