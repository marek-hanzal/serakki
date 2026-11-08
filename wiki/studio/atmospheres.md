# Atmospheres and light

**An Atmosphere sets a Space’s light and mood.** Use it for a sunny clearing, a lamp-lit cave, or a changing day. Several Spaces can share one; editing it changes their shared setting.

## Set a room’s mood

1. Open **Atmospheres** and create a definition.
2. Open **Timeline** and choose **Edit** or press **E** to author the appearances. An empty timeline leaves the Space lit by Item lamps and glowing surfaces. One point keeps the same appearance all day. Multiple points follow the game clock.
3. Name each point, edit its settings and Save. Open a saved point in **Timeline** to inspect it, or use **Preview time** in **General** to inspect any part of the day.
4. Open a **Space → Atmosphere**, select it, and Save the Space. Try it on Studio’s Board.

## Shape the light

| Setting | What to use it for |
| --- | --- |
| **Ambient → Board ambient / Item ambient** | Tint the Board and its objects independently. |
| **Brightness limit** | Cap how bright lit surfaces appear, even with overlapping lamps. |
| **Saturation** | **0** grayscale, **1** ordinary color, **2** vivid color. |
| **Bloom** | Add a soft glow to the lit world. **0** turns it off. |
| **Sun / Moon** | Enable directional light and set its shadow direction and strength. |
| **Shadow capacity** | Keep shadows visible under stronger competing light. |

Keep night ambient low if lamps should stand out. Raising lamp power cannot overcome a low Brightness limit.

## Build a day/night cycle

Choose a point on the **Timeline**, open **Edit**, and set its **Point time** and **Transition duration** in HH:mm. A point at **12:00** with a **00:30** blend begins blending at **11:30** and reaches its appearance across the Board at **12:00**. The preceding appearance holds until that window begins. A duration of **00:00** switches immediately at the point.

Every nonzero transition travels from left to right with a fixed soft edge. A blend must fit between its point and the preceding point, including across midnight. **Create point** starts at the next free minute outside an existing blend. Edit **Point time** to place it on the clock.

An **Atmosphere** Rule can check the Atmosphere alone or an optional named daily phase on its origin Space or a selected global Space. A phase lasts from its point time until the next point, through visual daily blends and across midnight. Transitions between Atmospheres leave the Rule inactive. Remove explicit point references before deleting a point; Atmosphere-only Rules do not protect individual points.

## Add a background

The **Background** controls add a color and optional repeating Material behind the Board, visible around its edges and through disabled-cell holes. Each timeline point can have its own sky, with smooth blends and camera parallax.

[Create clouds, stars, and their transitions.](backgrounds.md)

## Make a lamp

Edit an Item’s **Visuals → Lighting**. Enable **Emit light**, then set **Color**, **Power**, and **Radius (cells)** manually. Save and place it in a dim Space.

- **Light saturation** and **Nearby Item artwork → Tint / Artwork response** shape nearby pictures.
- **Cast shadows** controls the Item’s shadow; **Contact shadow** grounds its picture.
- Add [Material Emissive](materials.md#make-eyes-glow) if the lamp itself should glow.

For gameplay, check [Illumination](rules.md#illumination). To change a room during play, use the **Atmosphere** Outcome: [try the beacon example](examples/living-space.md#let-a-beacon-bring-a-storm).
