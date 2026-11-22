# Serakki Tutorial

This portable project owns the practice content of the tutorial shared by Serakki
and Serakki Mini: its Items, Spaces, Artwork, Materials and pack translations. The
standalone CLI validates and builds it into `build/`; Game packaging bundles that
pack with both editions and never lists or plays it as a Game.

[`TutorialPages`](../../@game/src/game-onboarding/constant/TutorialPages.ts) binds
the tutorial pages to Spaces of this project and states what that binding requires
of their UIDs, titles and descriptions.

See [player entry](../../docs/domains/game-onboarding.md).
