import { useState } from "react";
import { readMediaUrlKeyFn } from "~/resource-delivery/fn/readMediaUrlKeyFn";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

export namespace useGamePreviewController {
	export interface Props {
		readonly iconUrl?: MediaUrl;
		readonly pending?: boolean;
	}
	export type Output =
		| {
				readonly status: "pending" | "fallback";
		  }
		| {
				readonly status: "image";
				readonly url: MediaUrl;
				readonly key: string;
				readonly onFailureFn: () => void;
		  };
}

/** Failure belongs to media identity; keyed images retire native callbacks while MediaImage owns renewable loads. */
export const useGamePreviewController = ({
	iconUrl,
	pending = false,
}: useGamePreviewController.Props): useGamePreviewController.Output => {
	const [failedKey, setFailedKeyFn] = useState<string>();
	if (pending)
		return {
			status: "pending",
		};
	if (iconUrl === undefined)
		return {
			status: "fallback",
		};
	const key = readMediaUrlKeyFn(iconUrl);
	if (failedKey === key)
		return {
			status: "fallback",
		};
	return {
		status: "image",
		url: iconUrl,
		key,
		onFailureFn: () => setFailedKeyFn(key),
	};
};
