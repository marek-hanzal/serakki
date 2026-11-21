import { StudioTestUids } from "~test/project-authoring/support/studioTestPayload";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { serializeGameConfigFn } from "~studio/game-config/fn/serializeGameConfigFn";
import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

import { scheduleTask } from "@effect/atom-react";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterEach, describe, expect, it } from "vitest";

import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import {
	studioTestResources,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";

const registries: AtomRegistry.AtomRegistry[] = [];
const createRegistry = () => {
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	registries.push(registry);
	return registry;
};

afterEach(() => {
	for (const registry of registries.splice(0)) registry.dispose();
});

const createProject = (revision: number): ProjectPayloadSchema.Type => ({
	projectId: "project",
	title: "Project",
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: 1,
	revision,
	config: prepareGameConfigFn(studioTestPayload.config),
	resources: studioTestResources,
});

describe("StudioProjectAtom", () => {
	it("rejects an older repository snapshot", () => {
		const revisionA = 1;
		const revisionB = 2;
		const registry = createRegistry();
		const atom = StudioProjectAtom("project");
		registry.mount(atom);
		registry.set(atom, {
			project: createProject(revisionA),
		});
		registry.set(atom, {
			project: createProject(revisionB),
		});
		registry.set(atom, {
			project: createProject(revisionA),
		});

		expect(registry.get(atom)?.revision).toBe(revisionB);
	});

	it("queues config and resources together until a delayed predecessor closes their revision gap", () => {
		const registry = createRegistry();
		const atom = StudioProjectAtom("project");
		registry.mount(atom);
		const changedResources = studioTestResources.map((resource, index) =>
			index === 0
				? {
						...resource,
						version: "2",
					}
				: resource,
		);
		const commit = {
			...createProject(900),
			resources: changedResources,
		};

		registry.set(atom, {
			project: createProject(100),
		});
		registry.set(atom, {
			commit: {
				...commit,
				previousRevision: 250,
				config: prepareGameConfigFn({
					...serializeGameConfigFn(commit.config),
					items: {
						...Object.fromEntries(commit.config.itemById),
						[StudioTestUids.water]: {
							...requireConfigItem(commit.config, StudioTestUids.water),
							title: "Committed after asset",
						},
					},
				}),
			},
		});
		expect(registry.get(atom)?.revision).toBe(100);

		registry.set(atom, {
			project: createProject(250),
		});

		const projected = registry.get(atom);
		expect(projected?.revision).toBe(900);
		expect(projected?.config.itemById.get(StudioTestUids.water)?.title).toBe(
			"Committed after asset",
		);
		expect(projected?.resources).toBe(changedResources);
	});

	it("holds an item commit until an unmounted projection receives its loader snapshot", () => {
		const registry = createRegistry();
		const atom = StudioProjectAtom("project");
		registry.mount(atom);
		const commit = createProject(500);

		registry.set(atom, {
			commit: {
				...commit,
				previousRevision: 100,
			},
		});
		expect(registry.get(atom)).toBeUndefined();

		registry.set(atom, {
			project: createProject(100),
		});
		expect(registry.get(atom)?.revision).toBe(500);
	});

	it("keeps queued commits isolated to their Atom registry", () => {
		const first = createRegistry();
		const second = createRegistry();
		const atom = StudioProjectAtom("project");
		first.mount(atom);
		second.mount(atom);
		const commit = createProject(500);

		first.set(atom, {
			commit: {
				...commit,
				previousRevision: 100,
			},
		});
		second.set(atom, {
			project: createProject(100),
		});

		expect(first.get(atom)).toBeUndefined();
		expect(second.get(atom)?.revision).toBe(100);
	});
});
