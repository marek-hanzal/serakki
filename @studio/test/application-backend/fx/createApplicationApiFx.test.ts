import "~test/application-backend/serverfn/mockStartServerFunctions";
import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
import { cleanupMcpHarnesses } from "~test/authoring-mcp/http/support/createMcpHarness";
import {
	createSessionHarnessFn,
	createDelayedBodyFn,
} from "./createApplicationApiFx.test/createSessionHarnessFn";

afterEach(cleanupMcpHarnesses);

it("rejects an old JSON project body that finish after app session replacement", async () => {
	const { api, clients, repository } = await createSessionHarnessFn();
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: studioTestConfig,
			resources: [],
		}),
	);
	const idA = crypto.randomUUID();
	const idB = crypto.randomUUID();
	await api.request("/api/client/open", {
		method: "POST",
		headers: {
			"x-serakki-client": idA,
		},
	});
	const headers = {
		"x-serakki-client": idA,
	};
	const json = createDelayedBodyFn(
		JSON.stringify({
			projectId: project.projectId,
		}),
	);
	const requestFn = (path: string, body: ReadableStream<Uint8Array>, contentType: string) => {
		const init = {
			method: "POST",
			headers: {
				...headers,
				"content-type": contentType,
			},
			body,
			duplex: "half",
		};
		return api.fetch(new Request(`http://localhost${path}`, init));
	};
	try {
		const projectRequest = requestFn("/api/projects/delete", json.body, "application/json");
		await json.reading;
		expect(
			(
				await api.request("/api/client/open", {
					method: "POST",
					headers: {
						"x-serakki-client": idB,
					},
				})
			).status,
		).toBe(200);
		json.releaseFn();
		for (const response of await Promise.all([
			projectRequest,
		])) {
			expect(response.status).toBe(410);
		}
		expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).not.toBeNull();
	} finally {
		clients.closeFn();
	}
});
