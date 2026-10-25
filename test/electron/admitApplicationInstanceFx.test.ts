import { Effect } from "effect";
import { beforeEach, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
	lock: vi.fn(),
	on: vi.fn(),
	error: vi.fn(),
	focus: vi.fn(),
}));
vi.mock("electron", () => ({
	app: {
		requestSingleInstanceLock: harness.lock,
		on: harness.on,
	},
	dialog: {
		showErrorBox: harness.error,
	},
	BrowserWindow: {
		getAllWindows: () => [
			{
				isMinimized: () => false,
				focus: harness.focus,
			},
		],
	},
}));
import { admitApplicationInstanceFx } from "~electron/main/admitApplicationInstanceFx";

beforeEach(() => {
	vi.clearAllMocks();
	harness.lock.mockReturnValue(true);
});

it("refuses to route another profile or provider into the existing window", async () => {
	await Effect.runPromise(admitApplicationInstanceFx("/steam/account-a", true, false));
	const listener: unknown = harness.on.mock.calls[0]?.[1];
	if (typeof listener !== "function") throw new Error("Missing second-instance callback.");
	listener(undefined, [], "", {
		data: "/steam/account-b",
		steam: true,
	});
	listener(undefined, [], "", {
		data: "/steam/account-a",
		steam: false,
	});
	expect(harness.error).toHaveBeenCalledTimes(2);
	expect(harness.focus).not.toHaveBeenCalled();
	listener(undefined, [], "", {
		data: "/steam/account-a",
		steam: true,
	});
	expect(harness.focus).toHaveBeenCalledTimes(1);
});
