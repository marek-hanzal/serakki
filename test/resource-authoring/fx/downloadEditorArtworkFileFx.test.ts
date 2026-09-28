import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";

import { downloadEditorArtworkFileFx } from "~/resource-authoring/fx/downloadEditorArtworkFileFx";

const { requestMock } = vi.hoisted(() => ({
	requestMock: vi.fn(),
}));
vi.mock("node:https", () => ({
	request: requestMock,
}));

afterEach(() => requestMock.mockReset());

it("allows the public IPv4 address returned by the ChatGPT file host", async () => {
	requestMock.mockImplementation(() => {
		throw new Error("HTTPS request reached");
	});
	await expect(
		Effect.runPromise(downloadEditorArtworkFileFx("https://20.209.105.193/artwork.png")),
	).rejects.toThrow("HTTPS request reached");
	expect(requestMock).toHaveBeenCalledOnce();
	const options = requestMock.mock.calls[0]?.[1] as {
		readonly lookup: (
			hostname: string,
			options: {
				readonly all?: boolean;
			},
			callbackFn: (error: Error | null, address: unknown, family?: number) => void,
		) => void;
	};
	options.lookup(
		"oaisdmntprnortheu.blob.core.windows.net",
		{
			all: true,
		},
		(error, addresses) => {
			expect(error).toBeNull();
			expect(addresses).toEqual([
				{
					address: "20.209.105.193",
					family: 4,
				},
			]);
		},
	);
	options.lookup("oaisdmntprnortheu.blob.core.windows.net", {}, (error, address, family) => {
		expect(error).toBeNull();
		expect(address).toBe("20.209.105.193");
		expect(family).toBe(4);
	});
});

it("still rejects loopback and IPv4-mapped IPv6 before an HTTPS request", async () => {
	await expect(
		Effect.runPromise(downloadEditorArtworkFileFx("https://127.0.0.1/artwork.png")),
	).rejects.toThrow("Artwork download host is not public");
	await expect(
		Effect.runPromise(
			downloadEditorArtworkFileFx("https://[::ffff:20.209.105.193]/artwork.png"),
		),
	).rejects.toThrow("Artwork download host is not public");
	expect(requestMock).not.toHaveBeenCalled();
});
