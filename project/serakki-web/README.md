# Serakki Web

This single portable project owns the website's authored gameplay, Images,
Artwork and Music. The website uses the canonical config compiler and reference
validation directly, then publishes its own hosted pack using the same producer,
manifest and reader as the real browser Game. The site selects quality-60 AVIF
delivery; imported originals remain unchanged. Pack media/manifests live on the
independent Pack host, while native portable directory output remains unchanged.

There is no binding JSON in Project → Introduction. The gallery selects exactly
one Item with each Title `discovery-01` through `discovery-04`, in that order.
Each Item's Description supplies its visible caption, alongside its Artwork
and scale. Item UIDs remain runtime identities. Missing or duplicate slot Titles
produce a build warning and visible diagnostic rather than selecting a replacement.
Each illustration binds to exactly one Image by its exact `Title`, using the
website's role names (`hero`, `marek`, `animal`, `animal-corrupted`, `world-*`
and `agent-gear`). The website reads the source sidecars whose titles are also
retained in Serapack resource metadata. Missing or duplicate required titles
stop the build; unused Images are allowed. UIDs remain resource identities.
The remaining decorative references bind the exact resource Titles `Healing Kit`,
`Flint And Steel`, `Firewood` and `Burning Campfire` through that same admission.
Rendition sizing belongs to the website.
The gallery consumes compiled Item titles, the Artwork selected by each Item's Material, and authored scale.

The website selects exactly one Space definition with each title:

- `home-01`: Axe on Wood makes Firewood; Firewood on the empty fire ring prepares
  a Campfire; Flint and Steel on that Campfire lights it. The fire burns for three
  seconds of Board time, then leaves an extinguished fire ring and one pile of
  ash. Tools survive their use.
- `home-02`: Coins in a Pillow, Needle on that stuffed pillow, then the sewn
  Pillow on the Puppy. The puppy tears it for two seconds of Board time, then
  returns to its normal state and drops two tufts of cotton wool and two coins.
  This compact adaptation uses Serakki's original hidden-coins pillow artwork.
- `gameplay`: the six-column, four-row Jáchymov story with three masked corners in a 700px-wide, 3:2 frame.
  Click the mountains, bring Štěpán Šlik to the village, then put the growing town
  onto the mountains. Gather wood and stone to build the mint, refine silver and
  mint a thaler. Build and load a ship, cross the ocean and bring it to the harbour.
  The final Space reset rebuilds the current Jáchymov instance with modern Jáchymov, the thaler and a green
  dollar banknote. It retires old jobs and materials and stops further production.
  The valley uses painted clouds and a softly blue, starry night. Opening the mines moves the clock to dusk,
  minting the first coin reaches night, and completing the trade brings back morning.
- `line`: the production Space definition. Place the unique Item titled `Healing workshop`
  exactly once alongside its supplies. Give it exactly one Production Line titled
  `Cure the bear`; successful start of that exact bound Line triggers the healthy bear.
  Build admission resolves these site-only title roles to the project's numeric UIDs.
  Gameplay and frame events use those exact UIDs, never display titles.

The two opening demos use 3 × 3 Boards in square frames. Each Space owns its
own single-phase Atmosphere, Emberlight for the campfire and Sage Daylight for the pillow.

The browser Studio loads the complete project and its authored start spaces. It
requires no Space definition titled `studio`.

There are no board or line UID maps in Introduction. Space definition UIDs retain their
runtime identity; titles identify the web slots. Other Space definitions may remain in
the project without appearing on the landing. Missing/duplicate slot titles,
missing root/event identity and invalid root placement produce build warnings
and visible diagnostics at the affected surface, which starts no session.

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

See [website ownership](../../src/site-home/README.md)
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
