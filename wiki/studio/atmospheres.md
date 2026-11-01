# Atmospheres and light

**An Atmosphere sets a Space’s light and mood.** Use it for a sunny clearing, a lamp-lit cave, or a changing day. Several Spaces can share one; editing it changes their shared setting.

## Set a room’s mood

1. Open **Atmospheres** and create a definition.
2. In **General → Lighting mode**, choose:

| Mode | Good for |
| --- | --- |
| **Off** | Darkness lit by Item lamps and glowing surfaces. |
| **Fixed** | A cave or interior with steady ambient light. |
| **Day / night cycle** | An outdoor world that follows the game clock. |

3. Adjust **Fixed**, or the cycle’s **Day / Dawn / Noon / Dusk / Night / Midnight** tabs, then Save.
4. Open a **Space → Atmosphere**, select it, and Save the Space. Try it on Studio’s Board.

## Shape the light

| Setting | What to use it for |
| --- | --- |
| **Board ambient / Item ambient — Color and Intensity** | Tint the Board and its objects independently. |
| **Brightness limit** | Cap how bright lit surfaces appear, even with overlapping lamps. |
| **Saturation** | **0** grayscale, **1** ordinary color, **2** vivid color. |
| **Bloom** | Add a soft glow to the lit world. **0** turns it off. |
| **Sun / Moon shadows** | Give daylight or moonlight a direction and shadow strength. |
| **Shadow capacity** | Keep shadows visible under stronger competing light. |

Keep night ambient low if lamps should stand out. Raising lamp power cannot overcome a low Brightness limit.

## Build a day/night cycle

Use **Timing** to set each special phase’s **Starts at (HH:mm)** and **Duration (HH:mm)**. Enter **13** for 13:00. Windows follow **Midnight → Dawn → Noon → Dusk** and must not overlap.

In **Color front**, enable **Travel across the Board** for a moving transition. **Travel angle → 0** moves left to right; **90** moves top to bottom. **Front irregularity** bends its edge. **Band width** in Timing controls each phase’s breadth.

The cycle follows the shared game clock. [Time fact Rules](rules.md#time) use the explicitly selected Atmosphere’s timing; a travelling visual front does not move that calendar.

## Add a background

The upcoming **Background** controls add a color and optional repeating Material behind the Board, visible around its edges and through disabled-cell holes. Each cycle phase can have its own sky, with smooth blends and camera parallax.

[Plan clouds, stars, and their transitions.](backgrounds.md)

## Make a lamp

Edit an Item’s **Visuals → Lighting**. Enable **Emit light**, choose a **Starting preset** such as Torch, then adjust **Color**, **Power**, and **Radius (cells)**. Save and place it in a dim Space.

- **Light saturation** and **Nearby Item artwork → Tint / Artwork response** shape nearby pictures.
- **Cast shadows** controls the Item’s shadow; **Contact shadow** grounds its picture.
- Add [Material Emissive](materials.md#make-eyes-glow) if the lamp itself should glow.

For gameplay, check [Illumination or Light color](rules.md#light-and-color). To change a room during play, use the **Atmosphere** Outcome: [try the beacon example](examples/living-space.md#let-a-beacon-bring-a-storm).
