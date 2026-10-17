import { Effect } from "effect";
import type { RemoteFileSystem } from "~/remote-filesystem/service/RemoteFileSystem";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import {
	createRepositoryFx,
	createStorageFn,
} from "../createRemoteProjectRepositoryFx.test/storage";

export const createFixtureFn = async () => {
	const storage = createStorageFn();
	const seed = await Effect.runPromise(createRepositoryFx(storage.fileSystem));
	const project = await Effect.runPromise(
		seed.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: editorTestPayload.config,
			resources: editorTestPayload.resources,
		}),
	);
	const markerPath = [
		...storage.files.keys(),
	].find((path) => path.endsWith("/project.json"));
	const item = project.config.itemById.get("water");
	if (markerPath === undefined || item === undefined) throw new Error("Missing project fixture.");
	const root = markerPath.slice(0, -"project.json".length);
	const itemPath = `${root}items/water.json`;
	const writes: string[] = [];
	let writing = false;
	const readFx = <A>(effect: Effect.Effect<A, unknown>) =>
		Effect.suspend(() =>
			writing ? Effect.fail(new Error("Unexpected storage readback.")) : effect,
		);
	const fileSystem: RemoteFileSystem = {
		...storage.fileSystem,
		readFx: (path) => readFx(storage.fileSystem.readFx(path)),
		readFilesFx: (paths) => readFx(storage.fileSystem.readFilesFx(paths)),
		listFx: (prefix) => readFx(storage.fileSystem.listFx(prefix)),
		statFx: (path) => readFx(storage.fileSystem.statFx(path)),
		writeFx: (path, bytes, contentType) =>
			Effect.suspend(() => {
				writing = true;
				writes.push(path);
				return storage.fileSystem.writeFx(path, bytes, contentType);
			}),
		writeFilesFx: (files) =>
			Effect.forEach(files, ({ path, bytes, contentType }) =>
				fileSystem.writeFx(path, bytes, contentType),
			).pipe(Effect.asVoid),
		removeFx: () => Effect.fail(new Error("Unexpected storage removal.")),
		removeFilesFx: () => Effect.fail(new Error("Unexpected storage removals.")),
	};
	const repository = await Effect.runPromise(createRepositoryFx(fileSystem));
	return {
		storage,
		repository,
		project,
		item,
		root,
		itemPath,
		markerPath,
		writes,
		props: {
			projectId: project.projectId,
			expectedRevision: project.revision,
			item: {
				...item,
				title: "Updated Water",
			},
		},
	};
};
