# Light the way to a mine cart

This is a small version of the mine puzzle discussed for Mini. Build it with a real lamp for the player to see and a [Pattern](../../glossary.md#pattern) for the gameplay check.

## Make a light the player can move

1. Create **Lit Lantern**. Open **Visuals → Lighting → Emit light** and give it a warm color, visible Power and a Radius of a few cells. Use a dim, nonzero ambient [Atmosphere](../../glossary.md#atmosphere) on the test room so players can still see the route.
2. Create **Dark siding** and **Revealed siding**, with a visible change such as an ore cart in the second picture.

## Require the lamp at the siding

1. On **Dark siding**, add a one-second [Interval](../../glossary.md#interval).
2. In its **[Available](../../glossary.md#available) → Set up rules → Pattern**, choose the cell immediately to the left of the center and require **Item → Lit Lantern**. Leave the other cells ignored.
3. In **View outcomes**, add **[Replace](../../glossary.md#replace) → Revealed siding**. Keep Revealed siding without that timer for a permanent discovery.

## Try it

Place the lantern two cells away on the [Board](../../glossary.md#board). Its light can reach the siding, but the cart stays hidden. Move the lantern to the required left cell and let a pulse pass. The cart appears. Try the right cell on a fresh Board to check that direction matters.

To accept several lamp designs, put only their lit forms in a [Group](../../glossary.md#group) and use that Group in the Pattern. For a puzzle where any nearby lamp should work, use **Item exists → Group → Close** instead of the Pattern. [See light sources and Rules.](../rules.md#active-light-sources)
