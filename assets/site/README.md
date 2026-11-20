# Website asset inbox

Drop candidate recordings, screenshots, artwork, source exports, and notes here.
Files may be useful later; their presence does not mean the website uses them.
This directory is not copied into the public build. Keep private material out of Git.

Import selected decorative images into `project/serakki-web` through the Studio or
its CLI. Numeric resource UIDs in [site.json](../../@web/site.json) select website
roles. The CLI builds the portable project; Vite publishes that completed pack.
Web's [media task](../../@web/mise.toml) derives the favicon and social PNG/JPEG
exports. Do not copy decorative images directly into `public/`.
Keep candidate sources here only while useful. Preserve attribution and licensing
notes alongside supplied material.
