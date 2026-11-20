#pragma once

#include "identity/schema/identity.hpp"
#include "journal/service/journal.hpp"

#include <cstdint>

namespace serakki::inline next {
    // Which table an identity lives in; identities of all kinds share one issuer.
    enum class IdentityRole : std::uint8_t { none, item, space, job };

    // Identity → table row, an open-addressing table with linear probing and
    // backward-shift deletion whose cells are journaled, so a rolled-back command
    // also restores the index. The load stays below 3/4. The logical capacity is
    // a journaled cell too: a rolled-back rehash restores the layout and the mask
    // it was probed with, while the physical storage keeps its larger size.
    class IdentityIndex {
      public:
        struct Entry {
            IdentityRole role = IdentityRole::none;
            std::uint32_t row = 0;
        };

        explicit IdentityIndex(Journal &journal) : cells_(journal), shape_(journal), journal_(journal) {
            cells_.reserve(64);
            shape_.reserve(1);
            journal_.set(shape_, 0, Shape{0, 64});
            journal_.commit();
        }

        // The entry of an identity, live or as of a snapshot.
        [[nodiscard]] Entry find(Identity id, const Snapshot *snapshot = nullptr) const noexcept;
        void insert(Identity id, Entry entry);
        void erase(Identity id) noexcept;

        [[nodiscard]] std::uint32_t size() const noexcept {
            return shape_[0].size;
        }

      private:
        struct Cell {
            Identity key = 0;
            std::uint32_t row = 0;
            IdentityRole role = IdentityRole::none;
        };

        struct Shape {
            std::uint32_t size = 0, capacity = 0;
        };

        [[nodiscard]] std::uint32_t mask() const noexcept {
            return shape_[0].capacity - 1;
        }
        [[nodiscard]] static std::uint32_t home(Identity id, std::uint32_t mask) noexcept {
            // Fibonacci hashing spreads the sequential identities of one issuer.
            return static_cast<std::uint32_t>((id * 0x9e3779b97f4a7c15ULL) >> 32) & mask;
        }
        [[nodiscard]] std::uint32_t home(Identity id) const noexcept {
            return home(id, mask());
        }
        void grow();

        Column<Cell> cells_;
        Column<Shape> shape_;
        Journal &journal_;
    };
} // namespace serakki::inline next
