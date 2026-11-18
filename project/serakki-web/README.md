# Serakki Web

This portable project owns the website's authored gameplay, Images, Artwork and
Music. The standalone CLI compiles and validates it into `build/`; Web's Nitro
publishes that exact directory under its manifest hash, with flat filenames.
Artwork uses the canonical Build's 512px limit; imported originals stay unchanged.

[`@web/site.json`](../../@web/site.json) selects website content through numeric UIDs:

- Images and Artwork for the named page illustration roles.
- Three Board Spaces: the campfire (`home-01`), pillow and puppy (`home-02`),
  and the Jáchymov story (`gameplay`).
- Four ordered gallery Items. Their Description, Material Artwork and scale
  remain authored here and are projected from the compiled pack.
- The production Board, workshop Item and exact line whose confirmed start heals
  the bear. The workshop must occur once on that Board and own the selected line.

Renaming a title does not change a binding. Update `site.json` when replacing a
referenced resource or definition with a new UID. Missing bindings reject the
page metadata; there is no title-based fallback or separate role diagnostic UI.
The browser Studio loads the complete pack with its authored start spaces and
requires no extra website binding.

The two opening demos use 3 × 3 Boards in square frames. Each Space owns its
own single-phase Atmosphere, Emberlight for the campfire and Sage Daylight for the pillow.

Large illustrations are Images; smaller gameplay compositions use Artwork.
The original lossless AVIF bodies, two Ogg/Opus Music examples, Hero and author
portrait remain project resources. Jáchymov art lives here too; identical wood,
stone, tree and Hero bodies reuse existing resource identities. The mobile
`mobile-gameplay-preview` Image shows the actual Jáchymov Board; the previous
capture remains as `Ghost Inn Mobile Preview`. Desktop Boards remain live.

Jáchymov is the website's example world, not Mini's adventure. The story compresses
centuries of trade to explain the origin of the name dollar, not a direct voyage
that founded the American currency. Studio Notes hold the walkthrough and historical
references. There is no separate Jáchymov source project.

See [website ownership](../../@web/src/site-home/README.md)
and [development commands](../../wiki/_internal/engineering/development.md#landing-inputs-and-demos).
Website output never becomes a new source project.

## Ghost Inn

The retained `Ghost Inn Workshop` Space definition owns a workshop and two Inventory portals. Woodland supplies
renewable wood, wool and wax; Guestrooms keep their state when revisited. Drag
cargo onto a portal to send it through, then activate the portal to follow it.
The return portal leads to the workshop. The two construction plans consume
their own single Unit when they finish, leaving permanent workshops.

Wood feeds the Carpenter; apply one plank to another to make a bed. Wool feeds the Loom;
apply one yarn to another to make cloth, and wool on cloth makes a teddy bear. A teddy on a
bed prepares it for a guest. A bare bed becomes haunted; its guest escapes
after 18 seconds unless a teddy settles it. Each settled guest gives one key;
apply one key to another to make the chest key.

Scissors on cloth cut wicks. Wick on wax makes an unlit candle; flint lights
it, and the candle fills the empty lantern. The reusable lantern lights the
chest, which then accepts the assembled key. The chest pays a guaranteed Loom
upgrade, three coins and a toy. Apply the upgrade to an idle Loom for twice
the yarn per wool and faster production. Coins on the beehive buy one of two
supply bundles; toys on settled guests earn wool.

All 38 Ghost Inn Items are separate from the existing website slot Items.
Their descriptions contain discovery hints. Loading `Ghost Inn Workshop` in Studio
starts this older example; its additional rooms initialize lazily through their
owning portals. The project and browser Studio start with Jáchymov.
