import { useCallback, useMemo } from "react";

interface DirectoryPickerWindow extends Window {
	readonly showDirectoryPicker?: (options: {
		readonly mode: "readwrite";
	}) => Promise<FileSystemDirectoryHandle>;
}

export namespace useDirectoryPicker {
	export interface Output {
		readonly supported: boolean;
		readonly pickDirectoryFn: () => Promise<FileSystemDirectoryHandle | undefined>;
	}
}

/** Starts the native picker in the originating click, before export preparation can lose activation. */
export const useDirectoryPicker = (): useDirectoryPicker.Output => {
	const browserWindow: DirectoryPickerWindow | undefined =
		typeof window === "undefined" ? undefined : window;
	const supported = typeof browserWindow?.showDirectoryPicker === "function";
	const pickDirectoryFn = useCallback(async () => {
		if (typeof browserWindow?.showDirectoryPicker !== "function")
			throw new Error("This browser does not support directory export.");
		try {
			return await browserWindow.showDirectoryPicker({
				mode: "readwrite",
			});
		} catch (cause) {
			if (cause instanceof DOMException && cause.name === "AbortError") return undefined;
			throw cause;
		}
	}, [
		browserWindow,
	]);
	return useMemo(
		() => ({
			supported,
			pickDirectoryFn,
		}),
		[
			supported,
			pickDirectoryFn,
		],
	);
};
