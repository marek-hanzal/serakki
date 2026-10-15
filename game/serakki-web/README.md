# Serakki Web

This standalone Mini project owns the website's authored gameplay, Images,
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
Rendition sizing belongs to the website.
The gallery consumes compiled Item titles, default Artwork layers and scale.

The website selects exactly one Template with each title:

- `home-01`: Axe on Wood makes Firewood; Firewood on the empty fire ring prepares
  a Campfire; Flint and Steel on that Campfire lights it. The fire burns for three
  seconds of Board time, then leaves an extinguished fire ring and one pile of
  ash. Tools survive their use.
- `home-02`: Coins in a Pillow, Needle on that stuffed pillow, then the sewn
  Pillow on the Puppy. The puppy tears it for two seconds of Board time, then
  returns to its normal state and drops two tufts of cotton wool and two coins.
  This compact adaptation uses Serakki's original hidden-coins pillow artwork.
- `gameplay`: the larger experience. The page reserves a 700 × 500px frame for
  the Ghost Inn's eight columns and six rows. The owner resizes and fills the actual Template;
  the website preserves authored dimensions and content.
- `line`: the production Template. Place Item UID `line` exactly once alongside
  its supplies. That Item owns the real production Lines; successful job start
  for Line UID `line-start` triggers the healthy bear. Display titles remain
  player-facing copy and do not identify the production root or event.

The browser Editor loads the complete project and its authored start spaces. It
requires no Template titled `editor`.

There are no board or line UID maps in Introduction. Template UIDs retain their
runtime identity; titles identify the web slots. Other Templates may remain in
the project without appearing on the landing. Missing/duplicate slot titles,
missing root/event identity and invalid root placement produce build warnings
and visible diagnostics at the affected surface, which starts no session.

Large illustrations are Images; smaller gameplay compositions use Artwork.
The original lossless AVIF bodies, two Ogg/Opus Music examples, Hero and author
portrait remain project resources. No screenshots replace live Boards.

See [website ownership](../../web/site/README.md#authored-playground-and-media)
and [development commands](../../DEVELOPMENT.md#website). Website output never
becomes a new source project.

## Ghost Inn

The `gameplay` start owns a workshop and two Inventory portals. Woodland supplies
renewable wood, wool and wax; Guestrooms keep their state when revisited. Drag
cargo onto a portal to send it through, then activate the portal to follow it.
The return portal leads to the workshop. The two construction plans consume
their own single Unit when they finish, leaving permanent workshops.

Wood feeds the Carpenter; two planks merge into a bed. Wool feeds the Loom;
two yarn merge into cloth, and wool on cloth makes a teddy bear. A teddy on a
bed prepares it for a guest. A bare bed becomes haunted; its guest escapes
after 18 seconds unless a teddy settles it. Each settled guest gives one key;
two keys merge into the chest key.

Scissors on cloth cut wicks. Wick on wax makes an unlit candle; flint lights
it, and the candle fills the empty lantern. The reusable lantern lights the
chest, which then accepts the merged key. The chest pays a guaranteed Loom
upgrade, three coins and a toy. Apply the upgrade to an idle Loom for twice
the yarn per wool and faster production. Coins on the beehive buy one of two
supply bundles; toys on settled guests earn wool.

All 38 Ghost Inn Items are separate from the existing website slot Items.
Their descriptions contain discovery hints. Start opens `gameplay`; the
additional rooms are initialized lazily by their owning portals.
