# Atmospheres and light

**An [Atmosphere](../glossary.md#atmosphere) sets a [Space](../glossary.md#space)’s light and mood.** Use it for a sunny clearing, a lamp-lit cave, or a changing day. Several Spaces can share one; editing it changes their shared setting.

## Set a room’s mood

1. Open **[Atmospheres](../glossary.md#atmosphere)** and create a definition.
2. Open **Timeline** and choose **Edit** or press **E** to author the appearances. An empty timeline leaves the [Space](../glossary.md#space) lit by [Item](../glossary.md#item) lamps and glowing surfaces. One [phase](../glossary.md#atmosphere-phase) keeps the same appearance all day. Multiple phases follow the game clock.
3. Name each phase, edit its settings and Save. Open a saved phase in **Timeline** to inspect it, or use **Preview time** in **General** to inspect any part of the day.
4. Open a **Space → Atmosphere**, select it, and Save the Space. Try it on Studio’s [Board](../glossary.md#board).

## Shape the light

| Setting | What to use it for |
| --- | --- |
| **Ambient → [Board](../glossary.md#board) ambient / [Item](../glossary.md#item) ambient** | Tint the Board and its objects independently. |
| **Brightness limit** | Cap how bright lit surfaces appear, even with overlapping lamps. |
| **Saturation** | **0** grayscale, **1** ordinary color, **2** vivid color. |
| **[Bloom](../glossary.md#bloom)** | Add a soft glow to the lit world. **0** turns it off. |
| **Sun / Moon** | Enable moving Sun/Moon lighting and set its strength. Direction follows the game clock. |
| **[Board AO](../glossary.md#board-ao)** | Color the soft contact shadow beneath the Board outline and its holes. White turns it off. |
| **[Ground fog](../glossary.md#ground-fog)** | Add a low layer of mist, with its own ambient color, density and height. |
| **Shadow capacity** | Keep shadows visible under stronger competing light. |

Keep night ambient low if lamps should stand out. Raising lamp power cannot overcome a low Brightness limit.

**Shadow capacity** is shared under **General**. The other settings belong to each Timeline phase.

For mist, open a phase's **Ground fog → Enable**. Start with **Density → 0.2** and **Height (cells) → 0.6**, then choose **Ambient color**. Density **0** makes it invisible; **Disable** removes that phase's fog. Board ambient intensity lights the fog's ambient color, and Item lamps add their own colors. Fog follows the phase's visual blend and leaves gameplay Conditions unchanged.

## Build a day/night cycle

Choose a [phase](../glossary.md#atmosphere-phase) on the **Timeline**, open **Edit**, and set its **Phase start** and **[Transition duration](../glossary.md#transition)** in HH:mm. A phase at **12:00** with a **00:30** blend begins blending at **11:30** and reaches its appearance across the [Board](../glossary.md#board) at **12:00**. The preceding appearance holds until that window begins. A duration of **00:00** switches immediately at the phase.

A single phase is marked **All day**. Create a second phase to reveal **Phase start** and **Transition → Transition duration**.

Daily transitions blend the whole scene uniformly throughout the complete window. Lighting, fog, shadows, Bloom, Board AO and Background share the same linear progress: halfway through the window, each appearance has half its weight. A blend must fit between its phase and the preceding phase, including across midnight. **Create phase** starts at the next free minute outside an existing blend. Edit **Phase start** to place it on the clock.

An **[Atmosphere](../glossary.md#atmosphere)** [Rule](../glossary.md#rule) can check the Atmosphere alone or an optional named daily phase on its origin [Space](../glossary.md#space) or a selected global Space. A phase lasts from its start time until the next phase, through visual daily blends and across midnight. Changing Atmospheres makes the target active for the Rule immediately, even while the visual transition continues. Remove explicit phase references before deleting a phase; Atmosphere-only Rules do not protect individual phases.

## Add a background

The **[Background](../glossary.md#background)** controls add a color and optional centered or repeating [Material](../glossary.md#material) behind the [Board](../glossary.md#board), visible around its edges and through disabled-cell holes. Each timeline [phase](../glossary.md#atmosphere-phase) can have its own sky, with smooth blends and camera parallax.

[Create clouds, stars, and their transitions.](backgrounds.md)

## Make a lamp

Edit an [Item](../glossary.md#item)’s **Visuals → Lighting**. Enable **Emit light**, then set **Color**, **Power**, and **Radius (cells)** manually. Save and place it in a dim [Space](../glossary.md#space).

- **Light saturation** and **Nearby Item artwork → Tint / [Artwork](../glossary.md#artwork) response** shape nearby pictures.
- **Cast shadows** controls the Item’s shadow; **Contact shadow** grounds its picture.
- Add [Material Emissive](materials.md#make-eyes-glow) if the lamp itself should glow.

For gameplay, check [Item/Group presence](rules.md#active-light-sources). To change a room during play, use the **[Atmosphere](../glossary.md#atmosphere)** [Outcome](../glossary.md#outcome): [try the beacon example](examples/living-space.md#let-a-beacon-bring-a-storm).
