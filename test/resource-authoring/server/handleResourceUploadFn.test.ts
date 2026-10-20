import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { handleResourceImportFn } from "~/resource-authoring/handler/handleResourceImportFn";
import { createProjectApiFixtureFn } from "~test/project-authoring/http/ProjectApi.test/fixture";
import "~test/application-backend/serverfn/mockStartServerFunctions";

it("does not consume multipart bytes while the shared source-transfer permit is held", async () => {
	const fixture = createProjectApiFixtureFn();
	const semaphore = fixture.backend.sourceTransfers;
	await Effect.runPromise(semaphore.take(1));
	const requested = vi.spyOn(semaphore, "withPermits");
	let pulls = 0;
	const body = new ReadableStream<Uint8Array>(
		{
			pull(controller) {
				pulls += 1;
				controller.enqueue(
					new TextEncoder().encode(
						'--upload\r\nContent-Disposition: form-data; name="files"; filename="Music.ogg"\r\nContent-Type: audio/ogg\r\n\r\nmusic\r\n--upload--\r\n',
					),
				);
				controller.close();
			},
		},
		{
			highWaterMark: 0,
		},
	);
	const url = new URL("http://localhost/api/editor/resources/import");
	url.searchParams.set(
		"metadata",
		JSON.stringify({
			projectId: "project",
			type: "music",
		}),
	);
	const init = {
		method: "POST",
		headers: {
			"Content-Type": "multipart/form-data; boundary=upload",
			"x-serakki-client": "client-one",
		},
		body,
		duplex: "half",
	} satisfies RequestInit & {
		duplex: "half";
	};
	const uploading = handleResourceImportFn({
		local: fixture.app.backend,
		request: new Request(url, init),
	});
	try {
		await vi.waitFor(() => expect(requested).toHaveBeenCalledWith(1));
		expect(pulls).toBe(0);
		expect(fixture.backend.importResourcesFx).not.toHaveBeenCalled();
	} finally {
		await Effect.runPromise(semaphore.release(1));
	}
	expect((await uploading).status).toBe(200);
	expect(pulls).toBe(1);
	expect(fixture.backend.importResourcesFx).toHaveBeenCalledOnce();
});
