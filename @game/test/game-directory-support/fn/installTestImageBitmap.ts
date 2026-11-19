import { vi } from "vitest";

export const installTestImageBitmap = () => {
	const close = vi.fn();
	vi.stubGlobal(
		"createImageBitmap",
		vi.fn(async () => ({
			width: 1,
			height: 1,
			close,
		})),
	);
};
