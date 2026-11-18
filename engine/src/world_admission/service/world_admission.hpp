#pragma once

#include "catalog/service/catalog.hpp"
#include "game_random/service/random.hpp"
#include "world_admission/schema/world_image.hpp"

#include <utility>

namespace serakki {
    class WireValue;
    class WorldAdmission;

    class AdmittedWorld {
      public:
        AdmittedWorld(AdmittedWorld &&) = default;
        AdmittedWorld &operator=(AdmittedWorld &&) = default;
        AdmittedWorld(const AdmittedWorld &) = delete;
        AdmittedWorld &operator=(const AdmittedWorld &) = delete;

        [[nodiscard]] const Catalog &catalog() const noexcept {
            return *catalog_;
        }

        [[nodiscard]] const WorldImage &values() const noexcept {
            return values_;
        }

      private:
        AdmittedWorld(const Catalog &catalog, WorldImage &&values)
            : catalog_(&catalog), values_(std::move(values)) {
        }

        const Catalog *catalog_;
        WorldImage values_;
        friend class WorldAdmission;
    };

    struct AdmittedCheckpoint {
        AdmittedWorld world;
        Identity cursor = 0;
        std::uint64_t sequence = 0;
        Random::Words random{};
    };

    class WorldAdmission {
      public:
        [[nodiscard]] static AdmittedCheckpoint checkpoint(WireValue source,
                                                           const Catalog &catalog);
        [[nodiscard]] static AdmittedWorld world(WorldImage &&values, const Catalog &catalog);
    };
} // namespace serakki
