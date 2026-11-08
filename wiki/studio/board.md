# Try your world

**Test one change at a time.** A working interaction is easier to extend than a [Board](../glossary.md#board) full of unfinished systems.

## A useful test loop

1. **Save** the [Item](../glossary.md#item), [Space](../glossary.md#space), [Material](../glossary.md#material), or [Atmosphere](../glossary.md#atmosphere) you changed.
2. Edit the test Space’s **[Board](../glossary.md#board)** using **Paint Item** and **Item brush**, then **Save**.
3. Open Studio’s **Board**, select that Space, and choose **Default** timing.
4. Perform the player action: click, choose [Production](../glossary.md#production), or drag onto a target.
5. Check the result. Then remove one requirement and try again.

Saved behavior changes reset the live test simulation. Keep a simple starting layout you can repeat.

**Default** timing proves ordinary pacing. **Speed up** accelerates the simulation; **Manual** pauses automatic updates so you can advance with **[Tick](../glossary.md#tick)**. The Board clock can test a time or phase without changing the Project’s Initial time. **Reset** returns the test to its saved starting layout and initial clock.

Studio's Board supplies its own cheat permission for testing. The installed game's global [Cheats](../glossary.md#cheats) and [Simple mode](../glossary.md#simple-mode) preferences do not configure this preview.

Use **Preview language** to inspect translated content. It changes this Board preview, not the game’s authored English text.

## If nothing happens

| Check | Look for |
| --- | --- |
| Where is the recipe? | Open the [Production](../glossary.md#production), timer or [Apply](../glossary.md#apply) / [Receive](../glossary.md#receive) rule that should run it. |
| Are requirements met? | [Available](../glossary.md#available) is unset or its [Condition](../glossary.md#condition) passes. Read any blocking hint. |
| Has started work paused? | The recipe's **[Run while](../glossary.md#run-while)** must remain true. Available only gates new starts. |
| Are materials in reach? | **Close** includes the eight neighboring cells. **Any** searches this [Space](../glossary.md#space). |
| Are you holding the Item? | Release the [held Item](../glossary.md#held-item) before expecting completion or using it as an ingredient. Its Rules still see it in the original cell. |
| Is there room? | [Item](../glossary.md#item) drops need free cells. |
| Has the [Interval](../glossary.md#interval) reached its next pulse? | Its period must pass in the owner’s local simulation scope. |
| Did an Interval pulse pass? | A blocked action waits for the next period. Use [Remove](../glossary.md#remove) or [Replace](../glossary.md#replace) to end its phase. |
| Did a [Counter](../glossary.md#counter) reach its limit? | Check its actual value and effective limits in the live Item Detail. Zero has no implicit consequence. |

Use the Item’s **Explore → Diagnostics** for additional authoring checks.

> **Try both directions.** Hammer onto Foundation and Foundation onto Hammer are different interactions.
