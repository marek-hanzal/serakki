import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { afterEach, expect, it } from "vitest";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	readMcpProjectTokenFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("reads captured validation diagnostics from the original revision after the blocker is fixed", async () => {
	const { ownership, port, repository } = await createMcpHarness();
	const { config, resources } = studioTestPayload;
	const { projectId } = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: {
				...config,
				resources: {
					...config.resources,
					hero: "missing-review-hero",
				},
			},
			resources,
		}),
	);
	ownership.setProjectContextFn(projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const captured = await client.callTool({
		name: "validate_project",
		arguments: {
			format: "json",
			publishReport: true,
		},
	});
	expect(captured.isError).not.toBe(true);
	const publication = captured.structuredContent;
	const original = captured.content[0];
	if (
		!isMatching(
			{
				reportUri: P.string,
			},
			publication,
		) ||
		!isMatching(
			{
				type: "text",
				text: P.string,
			},
			original,
		)
	)
		throw new Error("Missing validation report publication.");
	const uri = publication.reportUri;
	const baseline = JSON.parse(original.text);
	expect(baseline.errors).toBe(1);
	expect(baseline.diagnostics).toContainEqual(
		expect.objectContaining({
			code: "resource:missing",
			path: [
				"resources",
				"hero",
			],
		}),
	);
	const token = await readMcpProjectTokenFn(client);
	const fixed = await client.callTool({
		name: "edit_project",
		arguments: {
			input: JSON.stringify({
				token,
				patch: {
					resources: config.resources,
				},
			}),
		},
	});
	expect(fixed.isError).not.toBe(true);
	const current = await client.callTool({
		name: "validate_project",
		arguments: {
			format: "json",
		},
	});
	const currentContent = current.content[0];
	if (
		!isMatching(
			{
				type: "text",
				text: P.string,
			},
			currentContent,
		)
	)
		throw new Error("Missing current validation result.");
	const now = JSON.parse(currentContent.text);
	expect(now.revision).not.toBe(baseline.revision);
	expect(now.errors).toBe(0);
	expect((await client.listResources()).resources).toContainEqual(
		expect.objectContaining({
			uri,
		}),
	);
	expect(
		(
			await client.readResource({
				uri,
			})
		).contents,
	).toEqual([
		{
			uri,
			mimeType: "application/json",
			text: original.text,
		},
	]);
	ownership.clearProjectContextFn(projectId);
	expect((await client.listResources()).resources.map((resource) => resource.uri)).not.toContain(
		uri,
	);
	await expect(
		client.readResource({
			uri,
		}),
	).rejects.toBeDefined();
	ownership.setProjectContextFn(projectId);
	expect((await client.listResources()).resources.map((resource) => resource.uri)).not.toContain(
		uri,
	);
	await expect(
		client.readResource({
			uri,
		}),
	).rejects.toBeDefined();
});
