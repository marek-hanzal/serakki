# Serakki Web

This standalone Mini project owns the website's authored gameplay, Images,
Artwork and Music. The website uses the canonical config compiler and reference
validation directly, then publishes imported source media with website-owned
lossy AVIF compression and rendition sizing. Website preparation never creates or extracts a Serapack.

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

- `home-01`: the spark/firewood experiment.
- `home-02`: the Puppy/Fawn experiment.
- `gameplay`: the larger experience. The page reserves a 700 × 500px frame for
  seven columns and five rows. The owner resizes and fills the actual Template;
  the website preserves authored dimensions and content.
- `editor`: the browser Editor's initial Template.
- `line`: the production Template. Place Item UID `line` exactly once alongside
  its supplies. That Item owns the real production Lines; successful job start
  for Line UID `line-start` triggers the healthy bear. Display titles remain
  player-facing copy and do not identify the production root or event.

There are no board or line UID maps in Introduction. Template UIDs retain their
runtime identity; titles identify the web slots. Other Templates may remain in
the project without appearing on the landing. Missing/duplicate slot titles,
missing root/event identity and invalid root placement produce build warnings
and visible diagnostics at the affected surface, which starts no session.

Large illustrations are Images; smaller gameplay compositions use Artwork.
The original lossless AVIF bodies, two Ogg/Opus Music examples, Hero and author
portrait remain project resources. No screenshots replace live Boards.

See [website ownership](../../website/README.md#authored-playground-and-media)
and [development commands](../../DEVELOPMENT.md#website). Website output never
becomes a new source project.
