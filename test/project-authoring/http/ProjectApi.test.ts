import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";

import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { createHttpProjectRepositoryFx } from "~/project-authoring/fx/createHttpProjectRepositoryFx";
import { createProjectWriteAdmissionFx } from "~/project-authoring/fx/createProjectWriteAdmissionFx";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { createProjectApiFixtureFn } from "./ProjectApi.test/fixture";
import {
	editorProjectIpcCommit,
	editorProjectIpcProject,
} from "~test/electron/editor-project/ipc/support/createEditorProjectIpcRepository";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";

const createClientFn = (connection: BackendConnection) => {
	const admission = Effect.runSync(createProjectWriteAdmissionFx);
	const repository = Effect.runSync(
		createHttpProjectRepositoryFx.pipe(
			Effect.provideService(BackendConnection, connection),
			Effect.provideService(ProjectWriteAdmission, admission),
		),
	);
	return {
		repository,
		admission,
	};
};

describe("ProjectApi", () => {
	it("preserves exact JSON identities and revision tokens while publishing only canonical config", async () => {
		const fixture = createProjectApiFixtureFn();
		const { repository } = createClientFn(fixture.connection);
		const projectId = "project-\ud800/日本";
		const item = {
			...editorTestPayload.config.items.water,
			uid: "item-\udc00",
		};
		await Effect.runPromise(repository.readProjectFx(projectId));
		expect(fixture.repository.readProjectFx).toHaveBeenCalledExactlyOnceWith(projectId);
		const commit = await Effect.runPromise(
			repository.upsertItemFx({
				projectId,
				item,
				expectedRevision: 7,
			}),
		);
		expect(fixture.repository.upsertItemFx).toHaveBeenCalledExactlyOnceWith({
			projectId,
			item,
			expectedRevision: 7,
		});
		expect(commit.config.itemById.has("water")).toBe(true);
		expect(fixture.backend.notifyProjectChangedFn).toHaveBeenCalledWith(
			projectId,
			"client-one",
			"generation-one",
		);
		const response = await fixture.app.request("/api/projects/read", {
			method: "POST",
			headers: {
				"content-type": "application/json",
			},
			body: JSON.stringify({
				projectId,
			}),
		});
		const payload = await response.json();
		expect(payload.value.config).not.toHaveProperty("itemById");
	});
	it("validates requests before unavailable service and never executes rejected requests", async () => {
		const fixture = createProjectApiFixtureFn("Disk unavailable.");
		const invalid = await fixture.app.request("/api/projects/read", {
			method: "POST",
			headers: {
				"content-type": "application/json",
			},
			body: '{"projectId":""}',
		});
		expect(await invalid.json()).toMatchObject({
			error: {
				message: "The editor project request is invalid.",
			},
		});
		expect(fixture.repository.readProjectFx).not.toHaveBeenCalled();
		const valid = await fixture.app.request("/api/projects/read", {
			method: "POST",
			headers: {
				"content-type": "application/json",
			},
			body: '{"projectId":"valid"}',
		});
		expect(await valid.json()).toMatchObject({
			error: {
				message: "Disk unavailable.",
			},
		});
	});
	it("retains typed revision conflicts and excludes writes during replacement before HTTP dispatch", async () => {
		const fixture = createProjectApiFixtureFn();
		const { repository, admission } = createClientFn(fixture.connection);
		const request = {
			projectId: "project-one",
			expectedRevision: 1,
			resourceUid: "track",
			title: "Dusty Plains",
		};
		const release = await Effect.runPromise(
			admission.acquireReplacementFx("refresh-project", () => false),
		);
		const blocked = await Effect.runPromise(
			Effect.flip(repository.saveResourceMetadataFx(request)),
		);
		expect(blocked.operation).toBe("save-resource-metadata");
		expect(fixture.connection.fetchFn).not.toHaveBeenCalled();
		await Effect.runPromise(release);
		vi.mocked(fixture.repository.saveResourceMetadataFx).mockReturnValue(
			Effect.fail(
				new ProjectRepositoryError({
					operation: "save-resource-metadata",
					reason: "revision-conflict",
					message: "Stale revision.",
				}),
			),
		);
		const conflict = await Effect.runPromise(
			Effect.flip(repository.saveResourceMetadataFx(request)),
		);
		expect(conflict).toMatchObject({
			reason: "revision-conflict",
			operation: "save-resource-metadata",
			message: "Stale revision.",
		});
		expect(fixture.backend.notifyProjectChangedFn).not.toHaveBeenCalled();
	});
	it("rejects native file paths before replacement while admitting metadata through the same JSON route", async () => {
		const fixture = createProjectApiFixtureFn();
		const request = {
			projectId: "project-one",
			expectedRevision: 3,
			resourceUid: "image-one",
			resource: {
				uid: "image-one",
				type: "image",
				title: "Updated",
			},
		};
		const rejected = await fixture.app.request("/api/projects/resources/replace", {
			method: "POST",
			headers: {
				"content-type": "application/json",
			},
			body: JSON.stringify({
				...request,
				resource: {
					...request.resource,
					path: "/private/source.png",
					size: 3,
				},
			}),
		});
		expect(await rejected.json()).toMatchObject({
			type: "failure",
			error: {
				operation: "replace-resource",
				message: "The editor project request is invalid.",
			},
		});
		expect(fixture.repository.replaceResourceFx).not.toHaveBeenCalled();
		expect(fixture.backend.notifyProjectChangedFn).not.toHaveBeenCalled();
		const accepted = await fixture.app.request("/api/projects/resources/replace", {
			method: "POST",
			headers: {
				"content-type": "application/json",
			},
			body: JSON.stringify(request),
		});
		expect(await accepted.json()).toMatchObject({
			type: "success",
		});
		expect(fixture.repository.replaceResourceFx).toHaveBeenCalledExactlyOnceWith(request);
	});
	it("rejects malformed project and commit publications as typed HTTP failures", async () => {
		const fixture = createProjectApiFixtureFn();
		const connection = {
			...fixture.connection,
			fetchFn: vi.fn(async () =>
				Response.json({
					type: "success",
					value: {
						...editorProjectIpcProject,
						config: editorTestPayload.config,
						revision: -1,
					},
				}),
			),
		};
		const { repository } = createClientFn(connection);
		expect(
			await Effect.runPromise(Effect.flip(repository.readProjectFx("project-one"))),
		).toMatchObject({
			operation: "read-project",
			message: "The editor HTTP response is invalid.",
		});
		connection.fetchFn.mockResolvedValueOnce(
			Response.json({
				type: "success",
				value: {
					...editorProjectIpcCommit,
					config: editorTestPayload.config,
					previousRevision: 1,
				},
			}),
		);
		expect(
			await Effect.runPromise(
				Effect.flip(
					repository.upsertItemFx({
						projectId: "project-one",
						item: editorTestPayload.config.items.water,
					}),
				),
			),
		).toMatchObject({
			operation: "upsert-item",
			message: "The editor HTTP response is invalid.",
		});
	});
	it("rejects Note responses outside the requested project and preserves void JSON envelopes", async () => {
		const fixture = createProjectApiFixtureFn();
		const { repository } = createClientFn(fixture.connection);
		expect(
			await Effect.runPromise(
				repository.deleteNoteFx({
					projectId: "project-one",
					noteId: "note-one",
					expectedUpdatedAtMs: 4,
				}),
			),
		).toBeUndefined();
		const failure = await Effect.runPromise(
			Effect.flip(repository.listNotesFx("different-project")),
		);
		expect(failure).toMatchObject({
			operation: "list-notes",
			message: "The editor HTTP response is invalid.",
		});
	});
});
