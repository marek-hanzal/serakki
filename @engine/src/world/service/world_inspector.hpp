#pragma once

namespace serakki {
    class World;

    // Diagnostic proof reads canonical physical rows before checking derived owners.
    // It is never part of a timed command or a writer's normal settlement path.
    class WorldInspector {
      public:
        static void inspect(const World &world);
    };
} // namespace serakki
