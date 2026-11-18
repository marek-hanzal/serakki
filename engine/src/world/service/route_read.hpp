#pragma once

#include "catalog/schema/selector.hpp"
#include "world/schema/item.hpp"
#include <optional>
#include <span>

namespace serakki {
    struct CatalogItem;
    struct CatalogSpace;
    class WorldRead;

    // One lexical, read-only route pass. The reader/guard outlive this borrow;
    // no World write or guard transition may occur until the pass returns its Step.
    class RouteRead {
      public:
        struct Item {
            ItemHandle handle;
            const CatalogItem *definition = nullptr;
        };

        [[nodiscard]] ItemHandle source() const noexcept {
            return source_;
        }

        [[nodiscard]] BoardLocation origin() const noexcept {
            return origin_;
        }

        [[nodiscard]] const CatalogItem &source_definition() const noexcept {
            return *source_definition_;
        }

        [[nodiscard]] const CatalogSpace &geometry() const noexcept {
            return *geometry_;
        }

        [[nodiscard]] bool indexed() const noexcept {
            return indexed_;
        }

        [[nodiscard]] std::span<const std::uint64_t> occupied_rows() const;
        [[nodiscard]] std::optional<Item> first_item() const;
        [[nodiscard]] std::optional<Item> next_item(const Item &item) const;
        [[nodiscard]] std::optional<Item> occupant(std::uint8_t x, std::uint8_t y) const;
        // Item facts come only from this view's immutable cursor/grid observation.
        [[nodiscard]] bool held(const Item &item) const;
        [[nodiscard]] GridPoint position(const Item &item) const;
        [[nodiscard]] std::uint64_t order_key(const Item &item) const;

      private:
        explicit RouteRead(const WorldRead &read) : read_(read) {
        }

        [[nodiscard]] std::optional<Item> item(PhysicalSlot slot) const;
        const WorldRead &read_;
        ItemHandle source_;
        BoardLocation origin_;
        const CatalogItem *source_definition_ = nullptr;
        const CatalogSpace *geometry_ = nullptr;
        PhysicalSlot room_ = no_slot, first_ = no_slot, item_slots_ = 0;
        bool indexed_ = false;
        std::span<const std::uint64_t> occupied_;
        friend class WorldRead;
    };
} // namespace serakki
