#pragma once

#include "wire/service/binary_reply.hpp"
#include "world/service/world.hpp"
#include <vector>

namespace serakki {
    class WorldEncoding {
      public:
        void state(BinaryReplyWriter &output, const WorldRead &read, CheckpointMode mode = CheckpointMode::exact);

      private:
        struct AtmosphereKey {
            Identity id = 0;
            PhysicalSlot room = no_slot;
            std::size_t insertion = 0;
        };

        // Encoding clears the live scratch; only capacity survives the call.
        std::vector<AtmosphereKey> atmosphere_order_;
    };
} // namespace serakki
