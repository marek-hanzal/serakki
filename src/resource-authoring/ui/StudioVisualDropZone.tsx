import { MediaImage } from "~/resource-delivery/ui/MediaImage";
import { useStudioVisualDropZoneController } from "./useStudioVisualDropZoneController";

import { Tx } from "~/translation/ui/Tx";
import { useTranslator } from "~/translation/ui/useTranslator";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";

interface Props extends useStudioVisualDropZoneController.Props {
	readonly dataUi: string;
	readonly error?: string;
}

/** The Artwork and Image workspaces share one visual selection and draft-preview control. */
export const StudioVisualDropZone = ({ currentUrl, dataUi, error, file, onFileFn }: Props) => {
	const translator = useTranslator();
	const {
		inputRef,
		previewUrl,
		dragging,
		openPickerFn,
		pickedFn,
		dragEnterFn,
		dragLeaveFn,
		dropFn,
	} = useStudioVisualDropZoneController({
		currentUrl,
		file,
		onFileFn,
	});
	return (
		<>
			<input
				ref={inputRef}
				type="file"
				accept=".png,.webp,.avif"
				className="hidden"
				onChange={pickedFn}
			/>
			<button
				data-action="replace image"
				type="button"
				className="grid min-h-48 w-full cursor-pointer place-items-center rounded-xl border border-dashed border-control-border bg-[var(--ak-studio-background)] p-6 text-center data-[ui-dragging=true]:border-control-drag data-[ui-dragging=true]:bg-accent/10 data-[ui-invalid=true]:border-control-invalid data-[ui-invalid=true]:ring-2 data-[ui-invalid=true]:ring-control-invalid/35"
				onClick={openPickerFn}
				onDragEnter={dragEnterFn}
				onDragLeave={dragLeaveFn}
				onDragOver={(event) => event.preventDefault()}
				onDrop={dropFn}
				{...readDataUiFn({
					dataUi,
					state: {
						dragging,
						invalid: error !== undefined,
					},
				})}
			>
				<span className="pointer-events-none grid w-full justify-items-center gap-3">
					{previewUrl === undefined ? (
						<span className="text-sm text-muted">
							<Tx label="Preparing image preview…" />
						</span>
					) : (
						<MediaImage
							src={previewUrl}
							alt=""
							className="max-h-64 max-w-full object-contain"
							draggable={false}
						/>
					)}
					<span className="font-semibold">
						{file?.name ?? translator.textFn("Replace image")}
					</span>
				</span>
			</button>
		</>
	);
};
