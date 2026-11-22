# Playing Serakki

**Move [Items](../glossary.md#item), try combinations, and watch what changes.** Each world supplies its own recipes and rules.

## On the Board

| Action | What to try |
| --- | --- |
| Click an [Item](../glossary.md#item) | Open its detail, or run its configured main action. |
| Drag one Item onto another | Try an [Apply](../glossary.md#apply) / [Receive](../glossary.md#receive). Direction matters: a key onto a lock can behave differently from a lock onto a key. |
| Open [Production](../glossary.md#production) | Choose a recipe and bring its ingredients into reach. |
| Use a portal or container | Enter another [Space](../glossary.md#space) or that container’s [Inventory](../glossary.md#inventory). |

Items can also act on their own: grow fruit, wander, change form, or react to the time of day and nearby objects.

While you [hold an Item](../glossary.md#held-item), it still occupies its starting cell. Other actions cannot spend or change it until you release it. Its work can advance, but completion waits; its timer pulses are skipped without catching up later. Items inside its existing Inventory keep running.

If the container owning your current room is destroyed, its room and contents disappear immediately. You return to the world’s home, with a short message naming the lost room and where you arrived. Home keeps its current state. If your room is rebuilt while its identity survives, you stay in the rebuilt room and see a brief explanation.

## Places you leave behind

Go exploring. Work and activity carry on in places you leave behind, just much more slowly. That includes rooms inside containers. The starting tutorial shows how much slower they run in your version of the game.

Come back and things pick up speed again. Returning resumes ordinary pacing for work still in progress. Day and night carry on as usual; a brief opportunity in another place can pass while you are away.

## From one job to a working factory

Early on, click to start one recipe when the machine and its ingredients are ready. Later, your world may offer physical order tickets with a requested quantity. Put them near the right workshop and keep it supplied.

Automation can let the factory attempt new work itself. Its setup decides whether it fulfils nearby tickets or keeps producing from available stock. Tickets and automation modules are authored [Items](../glossary.md#item) whose effects depend on that world.

## When an action will not run

1. Read its hint: a requirement may be missing.
2. Check ingredients and their distance from the acting [Item](../glossary.md#item).
3. Leave room for the results.
4. Keep any required reusable tools within reach while work runs.

## Player settings

Open **Settings → Game → [Simple mode](../glossary.md#simple-mode)** for help choosing an interaction. While dragging, matching Apply / Receive targets stay readable and unrelated Items dim. Requirements still decide whether the drop succeeds. This choice applies to the current game and later games, independently of their saves.

**Settings → Game → [Cheats](../glossary.md#cheats)** is a global choice too. While it is on, **Game Menu → Cheats** offers **Speed up**, **Mod+P** opens the item picker, and **Delete** or **Backspace** while dragging removes the dragged Item. Speed up lasts until you leave the game, and turning Cheats off returns to normal speed. Saves record nothing about cheats.

> **Experiment with direction and placement.** Moving the same objects into a different arrangement can change what they do.

Want to make those rules? [Open Studio.](../studio/overview.md)
