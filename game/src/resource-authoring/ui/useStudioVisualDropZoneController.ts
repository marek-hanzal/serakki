import {
	useLayoutEffect,
	useRef,
	useState,
	type ChangeEvent,
	type DragEvent,
	type RefObject,
} from "react";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

export namespace useStudioVisualDropZoneController {
	export interface Props {
		readonly currentUrl?: MediaUrl;
		readonly file?: File;
		readonly onFileFn: (file: File | undefined) => void;
	}
	export interface Output {
		readonly inputRef: RefObject<HTMLInputElement | null>;
		readonly previewUrl: MediaUrl | undefined;
		readonly dragging: boolean;
		readonly openPickerFn: () => void;
		readonly pickedFn: (event: ChangeEvent<HTMLInputElement>) => void;
		readonly dragEnterFn: (event: DragEvent<HTMLButtonElement>) => void;
		readonly dragLeaveFn: (event: DragEvent<HTMLButtonElement>) => void;
		readonly dropFn: (event: DragEvent<HTMLButtonElement>) => void;
	}
}

/** Owns the native picker intent, draft blob lease and drag presentation for one mounted visual resource form. */
export const useStudioVisualDropZoneController = ({
	currentUrl,
	file,
	onFileFn,
}: useStudioVisualDropZoneController.Props): useStudioVisualDropZoneController.Output => {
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
	const openPickerFn = () => {
		pickerRef.current = inputRef.current;
		inputRef.current?.click();
	};
	const pickedFn = (event: ChangeEvent<HTMLInputElement>) => {
		const ownsSelection = pickerRef.current === event.currentTarget;
		pickerRef.current = null;
		if (ownsSelection) onFileFn(event.currentTarget.files?.[0]);
		event.currentTarget.value = "";
	};
	const dragEnterFn = (event: DragEvent<HTMLButtonElement>) => {
		event.preventDefault();
		setDraggingFn(true);
	};
	const dragLeaveFn = (event: DragEvent<HTMLButtonElement>) => {
		event.preventDefault();
		setDraggingFn(false);
	};
	return {
		inputRef,
		previewUrl,
		dragging,
		openPickerFn,
		pickedFn,
		dragEnterFn,
		dragLeaveFn,
		dropFn,
	};
};
