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
	const forwardFn = vi.fn();
	await Effect.runPromise(
		admitApplicationInstanceFx({
			data: "/steam/account-a",
			steam: true,
			parallelPreview: false,
			refusal: {
				title: "Serakki is already running",
				message: "Close the running Serakki application first.",
			},
			onSecondInstanceFn: forwardFn,
		}),
	);
	const listener: unknown = harness.on.mock.calls[0]?.[1];
	if (typeof listener !== "function") throw new Error("Missing second-instance callback.");
	listener(undefined, [], "", {
		data: "/steam/account-b",
		steam: true,
		argv: [],
		directory: "/working",
	});
	listener(undefined, [], "", {
		data: "/steam/account-a",
		steam: false,
		argv: [],
		directory: "/working",
	});
	expect(harness.error).toHaveBeenCalledTimes(2);
	expect(harness.focus).not.toHaveBeenCalled();
	expect(forwardFn).not.toHaveBeenCalled();
	listener(
		undefined,
		[
			"--control",
			"--studio",
		],
		"/electron-directory",
		{
			data: "/steam/account-a",
			steam: true,
			argv: [
				"--studio",
				"project",
				"--control",
				"9223",
			],
			directory: "/working",
		},
	);
	expect(harness.focus).toHaveBeenCalledTimes(1);
	expect(harness.lock).toHaveBeenCalledWith({
		data: "/steam/account-a",
		steam: true,
		argv: process.argv.slice(1),
		directory: process.cwd(),
	});
	expect(forwardFn).toHaveBeenCalledWith(
		[
			"--studio",
			"project",
			"--control",
			"9223",
		],
		"/working",
	);
});
