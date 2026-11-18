#pragma once

#include "catalog/service/catalog.hpp"
#include "world/service/world.hpp"

#include <cstddef>
#include <cstdint>
#include <limits>
#include <optional>
#include <span>
#include <vector>

namespace serakki {
    // One sequential allocation scratch. Candidate identities are dense addresses in
    // one actual Board cohort, never global ordinals or authored demand-sized arrays.
    class MaterialAllocator {
      public:
        struct Claim {
            std::size_t input_index = 0;
            ItemHandle item;
            Identity id = 0;
        };

        struct Availability {
            std::uint64_t available = 0, missing = 0;
            bool ready = false;
        };

        explicit MaterialAllocator(const Catalog &catalog) : catalog_(catalog) {
        }

        MaterialAllocator(const MaterialAllocator &) = delete;
        MaterialAllocator &operator=(const MaterialAllocator &) = delete;

        // Invalidates the previous claims and admits authored quantities without
        // observing the World or allocating solver scratch.
        void admit(const CatalogRecipe &recipe);
        // Requires admit(recipe) before ordinary start refusals. Only a complete
        // solution exposes claims; buffers are bounded by the actual Board cohort.
        [[nodiscard]] std::optional<std::size_t>
        resolve_admitted(const WorldRead &current, ItemHandle owner, const CatalogRecipe &recipe);

        // Claims exist only on complete success, in authored-input/candidate order.
        // This view expires on the next admit()/resolve_admitted() or destruction.
        [[nodiscard]] std::span<const Claim> claims() const noexcept {
            return claims_;
        }

        [[nodiscard]] bool ready(const WorldRead &current, ItemHandle owner,
                                 const CatalogRecipe &recipe);
        // Detail and Studio also need per-input counts from the same disjoint allocation.
        [[nodiscard]] std::vector<Availability> inspect(const WorldRead &current, ItemHandle owner,
                                                        const CatalogRecipe &recipe);

      private:
        static constexpr auto absent = std::numeric_limits<std::size_t>::max();

        struct Source {
            ItemHandle item;
            Identity id = 0;
            CatalogSlot definition = missing_catalog_slot;
            std::uint8_t x = 0, y = 0, distance = 0;
        };

        struct Request {
            std::size_t begin = 0, count = 0;
            std::uint64_t quantity = 0;
            std::size_t assigned = 0, next = 0;
            std::size_t previous = absent;
            std::uint32_t through = 0, visited = 0;
        };

        [[nodiscard]] bool selected(const Selector &selector, CatalogSlot definition) const;
        [[nodiscard]] std::uint64_t count_single(const WorldRead &current, ItemHandle owner,
                                                 const CatalogMaterial &material) const;
        [[nodiscard]] std::optional<std::size_t> match(const WorldRead &current, ItemHandle owner,
                                                       const CatalogRecipe &recipe);
        [[nodiscard]] bool augment(std::size_t input);
        const Catalog &catalog_;
        std::vector<Source> stock_;
        std::vector<Request> requests_;
        std::vector<std::uint32_t> candidates_;
        std::vector<std::size_t> owners_;
        std::vector<std::size_t> order_;
        std::vector<std::size_t> pending_;
        std::vector<Claim> claims_;
        std::uint32_t search_stamp_ = 0;
    };
} // namespace serakki
