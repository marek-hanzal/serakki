#pragma once

#include "wire/service/json_bytes.hpp"
#include "world/service/world.hpp"
#include <vector>

namespace serakki::next {
class WorldEncoding {
  public:
    void state(JsonBytes &output, const WorldRead &read);
    static void item(JsonBytes &output, const WorldRead &read, ItemHandle item);

  private:
    struct AtmosphereKey {
        Identity id = 0;
        PhysicalSlot room = no_slot;
        std::size_t insertion = 0;
    };
    // Encoding clears the live scratch; only capacity survives the call.
    std::vector<AtmosphereKey> atmosphere_order_;
};
} // namespace serakki::next
