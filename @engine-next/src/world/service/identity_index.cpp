#include "world/service/identity_index.hpp"

#include <vector>

namespace serakki::inline next {
    IdentityIndex::Entry IdentityIndex::find(Identity id, const Snapshot *snapshot) const noexcept {
        const auto mask = (snapshot ? snapshot->read(shape_, 0) : shape_[0]).capacity - 1;
        for (auto slot = home(id, mask);; slot = (slot + 1) & mask) {
            const auto cell = snapshot ? snapshot->read(cells_, slot) : cells_[slot];
            if (cell.key == id)
                return {cell.role, cell.row};
            if (cell.key == 0)
                return {};
        }
    }

    void IdentityIndex::insert(Identity id, Entry entry) {
        SK_ASSERT(id != 0 && find(id).role == IdentityRole::none);
        if ((shape_[0].size + 1) * 4 > shape_[0].capacity * 3)
            grow();
        const auto mask = this->mask();
        auto slot = home(id);
        while (cells_[slot].key != 0)
            slot = (slot + 1) & mask;
        journal_.set(cells_, slot, Cell{id, entry.row, entry.role});
        journal_.set(shape_, 0, Shape{shape_[0].size + 1, shape_[0].capacity});
    }

    void IdentityIndex::erase(Identity id) noexcept {
        const auto mask = this->mask();
        auto slot = home(id);
        while (cells_[slot].key != id) {
            SK_ASSERT(cells_[slot].key != 0);
            slot = (slot + 1) & mask;
        }
        // Backward shift: pull each later cell of the run into the hole when its
        // home does not lie strictly between the hole and the cell.
        auto hole = slot;
        for (auto next = (hole + 1) & mask; cells_[next].key != 0; next = (next + 1) & mask) {
            const auto wanted = home(cells_[next].key);
            const bool stays = hole <= next ? (wanted > hole && wanted <= next) : (wanted > hole || wanted <= next);
            if (stays)
                continue;
            journal_.set(cells_, hole, cells_[next]);
            hole = next;
        }
        journal_.set(cells_, hole, Cell{});
        journal_.set(shape_, 0, Shape{shape_[0].size - 1, shape_[0].capacity});
    }

    // Rehashing rewrites every cell through the journal, so a rolled-back command
    // restores the previous layout; the larger capacity itself remains.
    void IdentityIndex::grow() {
        std::vector<Cell> live;
        const auto capacity = shape_[0].capacity;
        for (std::uint32_t slot = 0; slot < capacity; ++slot)
            if (cells_[slot].key != 0) {
                live.push_back(cells_[slot]);
                journal_.set(cells_, slot, Cell{});
            }
        cells_.reserve(capacity * 2);
        journal_.set(shape_, 0, Shape{shape_[0].size, capacity * 2});
        const auto mask = this->mask();
        for (const auto &cell : live) {
            auto slot = home(cell.key);
            while (cells_[slot].key != 0)
                slot = (slot + 1) & mask;
            journal_.set(cells_, slot, cell);
        }
    }
} // namespace serakki::inline next
