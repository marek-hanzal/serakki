// long-file: 285 lines; one hover-growth hit-target regression: the bulk is the projected camera and the overlapping two-actor scene it needs.
import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import { Effect } from "effect";
import {
	Group,
	Raycaster,
	Vector2,
	Vector3,
	Matrix4,
	Quaternion,
	Texture,
	Plane,
} from "three/webgpu";
import { describe, expect, it, vi } from "vitest";
import type { TileActor } from "~/tile-rendering/type/TileActor";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import { createMainActorStoreFx } from "~/tile-rendering/fx/createMainActorStoreFx";
import { createMainSurfaceFx } from "~/game-scene/fx/createMainSurfaceFx";
import { createTileActorFx } from "~/tile-rendering/fx/createTileActorFx";
import { updateTileActorFx } from "~/tile-rendering/fx/updateTileActorFx";
import { prepareTileActorFrameFx } from "~/tile-rendering/fx/prepareTileActorFrameFx";
import {
	ActorIds,
	palette,
	initialBoard,
	game,
	createApplication,
	item,
} from "~test/game-scene/fx/createMainSurfaceFx.test/fixture";

const bakedMaterialFn = (material: ArtworkMaterial): ArtworkMaterial => ({
	...material,
	definition: {
		...material.definition,
		baked: {
			resources: {},
			alphaBounds: {
				left: 0.05,
				right: 0.95,
				top: 0.05,
				bottom: 0.95,
			},
			mask: {
				width: 1,
				height: 1,
				padding: 0,
			},
		},
	},
});

describe("main surface", () => {
	it("keeps overlapping artwork's click and drop target independent of hover growth", async () => {
		const actorStore = Effect.runSync(createMainActorStoreFx());
		const application = createApplication();
		const { camera, stage, screen } = application;
		stage.scale.y = -1;
		camera.left = -screen.width;
		camera.right = screen.width;
		camera.top = screen.height;
		camera.bottom = -screen.height;
		camera.far = 200000;
		camera.up.set(0, 0, 1);
		// Center the camera between the two actors' ground anchors.
		const center = new Vector3(640 * 1.5, -640, 0);
		camera.position
			.copy(center)
			.addScaledVector(new Vector3(1, -1, Math.sqrt(2 / 3)).normalize(), 65536);
		camera.lookAt(center);
		camera.updateProjectionMatrix();
		camera.updateMatrixWorld();
		const reflection = new Matrix4().makeScale(1, -1, 1);
		const billboardQuaternion = new Quaternion().setFromRotationMatrix(
			reflection
				.clone()
				.multiply(new Matrix4().makeRotationFromQuaternion(camera.quaternion))
				.multiply(reflection),
		);
		const screenPointFn = (point: Vector3) => {
			const ndc = point.clone().project(camera);
			return {
				x: ((ndc.x + 1) * screen.width) / 2,
				y: ((1 - ndc.y) * screen.height) / 2,
			};
		};
		const surface = Effect.runSync(
			createMainSurfaceFx({
				application: {
					...application,
					projectFn: ({ x, y }) => screenPointFn(new Vector3(x, -y, 0)),
				},
				dropFeedback: {
					clearFx: Effect.void,
					closeFx: Effect.void,
					container: new Group(),
					renderFx: () => Effect.void,
				},
				game,
				initialBoard,
				palette,
			}).pipe(Effect.provideService(MainActorStore, actorStore)),
		);
		const texture = new Texture();
		const textures = {
			acquireAdvancedMaterialFn: () => ({
				releaseFn: () => {},
			}),
			acquireMaterialFn: () => ({
				textureFx: Effect.succeed(texture),
				maskTextureFx: Effect.succeed(undefined),
				releaseFn: () => {},
			}),
			closeFx: Effect.void,
		};
		try {
			const actors: TileActor[] = [];
			for (const [id, x, material] of [
				[
					ActorIds.back,
					0,
					bakedMaterialFn(
						createTestArtworkMaterial({
							materialUid: 309,
							artworkUid: 310,
							albedo: "resource:back",
						}),
					),
				],
				[
					ActorIds.front,
					1,
					bakedMaterialFn(
						createTestArtworkMaterial({
							materialUid: 311,
							artworkUid: 312,
							albedo: "resource:front",
						}),
					),
				],
			] as const) {
				const projected = {
					...item(
						id,
						{
							space: initialBoard.space,
							position: {
								x,
								y: 0,
							},
						},
						material,
					),
					artworkScale: 1,
				};
				const actor = Effect.runSync(
					createTileActorFx({
						frames: application.frames,
						item: projected,
						textures,
					}),
				);
				Effect.runSync(actorStore.setActorFx(actor));
				const pose = Effect.runSync(surface.readActorPoseFx(projected));
				if (pose === null) throw new Error("Missing actor pose.");
				pose.layer.add(actor.container);
				actor.container.position.set(pose.x, pose.y, 0);
				Effect.runSync(
					updateTileActorFx({
						actor,
						crossfadeArtworkFx: () => Effect.void,
						frames: application.frames,
						item: projected,
						palette,
						size: pose.size,
						textures,
					}),
				);
				actors.push(actor);
			}
			const [back, front] = actors;
			if (back === undefined || front === undefined)
				throw new Error("Missing overlapping actors.");
			await vi.waitFor(() =>
				expect(actors.every((actor) => actor.currentVisual.textureState === "ready")).toBe(
					true,
				),
			);
			for (const actor of actors)
				Effect.runSync(
					prepareTileActorFrameFx({
						actor,
						billboardQuaternion,
						shadows: false,
					}),
				);
			Effect.runSync(actorStore.replaceCanonicalItemsFx(actors.map((actor) => actor.item)));
			application.scene.updateMatrixWorld(true);
			// Just outside the front face's alpha bounds, but over the back face.
			const pointer = screenPointFn(
				front.currentVisual.primary.localToWorld(new Vector3(-0.46, 0.5, 0)),
			);
			const ray = new Raycaster();
			ray.setFromCamera(
				new Vector2(
					(pointer.x / screen.width) * 2 - 1,
					1 - (pointer.y / screen.height) * 2,
				),
				camera,
			);
			const ground = ray.ray.intersectPlane(
				new Plane(new Vector3(0, 0, 1), 0),
				new Vector3(),
			);
			if (ground === null) throw new Error("Missing ground intersection.");
			const hit = Effect.runSync(surface.readHitActorFx(pointer));
			expect(hit?.item.id).toBe(back.item.id);

			const facts = Effect.runSync(surface.readTargetFactsFx(ground.x, -ground.y, hit));

			expect(facts.commandTarget).toMatchObject({
				occupant: {
					itemId: ActorIds.back,
				},
				location: back.item.location,
			});
			front.hoverLayer.scale.setScalar(1.08);
			expect(Effect.runSync(surface.readHitActorFx(pointer))?.item.id).toBe(back.item.id);
			expect(Effect.runSync(surface.readTargetFactsFx(ground.x, -ground.y))).toEqual(facts);
			expect(front.hoverLayer.scale.x).toBe(1.08);
			expect(
				ray.intersectObject(front.currentVisual.primary, false)[0]?.uv?.x,
			).toBeGreaterThan(0.05);
			// Authored scale and alpha padding still govern ordinary picking.
			front.hoverLayer.scale.setScalar(1);
			application.scene.updateMatrixWorld(true);
			const inside = screenPointFn(
				front.currentVisual.primary.localToWorld(new Vector3(-0.44, 0.5, 0)),
			);
			expect(Effect.runSync(surface.readHitActorFx(inside))?.item.id).toBe(front.item.id);
			const prepareFrontFx = prepareTileActorFrameFx({
				actor: front,
				billboardQuaternion,
				shadows: false,
			});
			front.dragging = true;
			Effect.runSync(prepareFrontFx);
			// Release clears the gesture flag before the next frame retires the foreground face.
			front.dragging = false;
			expect(Effect.runSync(surface.readHitActorFx(inside))?.item.id).toBe(back.item.id);
			Effect.runSync(prepareFrontFx);
			expect(Effect.runSync(surface.readHitActorFx(inside))?.item.id).toBe(front.item.id);
			// Lift still picks at ground height; non-hover scale channels still change the silhouette.
			front.container.position.z = 120;
			expect(Effect.runSync(surface.readHitActorFx(inside))?.item.id).toBe(front.item.id);
			front.visualLayer.scale.setScalar(0.5);
			expect(Effect.runSync(surface.readHitActorFx(inside))?.item.id).toBe(back.item.id);
			front.visualLayer.scale.setScalar(1);
			front.lifecycleLayer.scale.setScalar(0.5);
			expect(Effect.runSync(surface.readHitActorFx(inside))?.item.id).toBe(back.item.id);
			front.lifecycleLayer.scale.setScalar(1);
			front.container.position.z = 0;
			front.item = {
				...front.item,
				artworkScale: 0.6,
			};
			Effect.runSync(
				updateTileActorFx({
					actor: front,
					crossfadeArtworkFx: () => Effect.void,
					frames: application.frames,
					item: front.item,
					palette,
					size: front.size,
					textures,
				}),
			);
			expect(Effect.runSync(surface.readHitActorFx(inside))?.item.id).toBe(back.item.id);
		} finally {
			Effect.runSync(actorStore.closeFx);
			Effect.runSync(surface.closeFx);
			texture.dispose();
		}
	});
});
