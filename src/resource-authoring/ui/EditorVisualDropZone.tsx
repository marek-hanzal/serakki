import { MediaImage } from "~/resource-delivery/ui/MediaImage";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { type DragEvent, useLayoutEffect, useRef, useState } from "react";

import { Tx } from "~/translation/ui/Tx";
import { useTranslator } from "~/translation/ui/useTranslator";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";

/** The Artwork and Image editors share one visual selection and draft-preview control. */
export const EditorVisualDropZone = ({
	currentUrl,
	dataUi,
	error,
	file,
	onFileFn,
}: {
	readonly currentUrl?: MediaUrl;
	readonly dataUi: string;
	readonly error?: string;
	readonly file?: File;
	readonly onFileFn: (file: File | undefined) => void;
}) => {
	const translator = useTranslator();
	const inputRef = useRef<HTMLInputElement>(null);
	const pickerRef = useRef<HTMLInputElement | null>(null);
	useLayoutEffect(
		() => () => {
			pickerRef.current = null;
		},
		[
			onFileFn,
		],
	);
	const [dragging, setDraggingFn] = useState(false);
	const [selectedUrl, setSelectedUrlFn] = useState<string>();
	useLayoutEffect(() => {
		if (file === undefined) {
			setSelectedUrlFn(undefined);
			return;
		}
		const url = URL.createObjectURL(file);
		setSelectedUrlFn(url);
		return () => URL.revokeObjectURL(url);
	}, [
		file,
	]);
	const dropFn = (event: DragEvent<HTMLButtonElement>) => {
		event.preventDefault();
		setDraggingFn(false);
		onFileFn(event.dataTransfer.files.item(0) ?? undefined);
	};
	const previewUrl = selectedUrl ?? currentUrl;
	return (
		<>
			<input
				ref={inputRef}
				type="file"
				accept=".png,.webp,.avif"
				className="hidden"
				onChange={(event) => {
					const ownsSelection = pickerRef.current === event.currentTarget;
					pickerRef.current = null;
					if (ownsSelection) onFileFn(event.currentTarget.files?.[0]);
					event.currentTarget.value = "";
				}}
			/>
			<button
				data-action="replace image"
				type="button"
				className="grid min-h-48 w-full cursor-pointer place-items-center rounded-xl border border-dashed border-control-border bg-[var(--ak-editor-background)] p-6 text-center data-[ui-dragging=true]:border-control-drag data-[ui-dragging=true]:bg-accent/10 data-[ui-invalid=true]:border-control-invalid data-[ui-invalid=true]:ring-2 data-[ui-invalid=true]:ring-control-invalid/35"
				onClick={() => {
					pickerRef.current = inputRef.current;
					inputRef.current?.click();
				}}
				onDragEnter={(event) => {
					event.preventDefault();
					setDraggingFn(true);
				}}
				onDragLeave={(event) => {
					event.preventDefault();
					setDraggingFn(false);
				}}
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
