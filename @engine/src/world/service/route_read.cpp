#include "world/service/route_read.hpp"
#include "catalog/service/catalog.hpp"
#include "world/service/world.hpp"
#include <memory>
#include <stdexcept>
#include <type_traits>

namespace serakki {
    std::optional<RouteRead> WorldRead::route_read(ItemHandle source) const & {
        const auto &point = header();
        if (source.slot == no_slot || source.slot >= point.item_slots)
            throw std::logic_error("Stale route source.");
        const auto identity = at(world_.identities_, source.slot);
        if (!identity.id || identity.generation != source.generation)
            throw std::logic_error("Stale route source.");
        const auto location = at(world_.locations_, source.slot);
        const auto room = at(world_.room_ids_, location.room).id;
        if (!room)
            return {};
        const auto &state = at(world_.room_state_, location.room);
        RouteRead result(*this);
        result.source_ = source;
        result.origin_ = {room, location.x, location.y};
        result.source_definition_ = &world_.catalog_.item_at(identity.definition);
        result.geometry_ = &world_.catalog_.space_at(state.active);
        result.room_ = location.room;
        result.first_ = state.item_head;
        result.item_slots_ = point.item_slots;
        result.indexed_ = !state.unsettled;
        if (result.indexed_) {
            static_assert(std::is_same_v<decltype(World::occupied_), Column<std::uint64_t, 64>>);
            if (!state.item_count)
                throw std::logic_error("A live route source lost its nonempty Board.");
            // link/import/rebuild materializes this whole page for an indexed
            // nonempty Board. room*64 is its first array element, never Column's
            // single-row absent-page default. The same reader pins this exact page.
            const auto &first = at(world_.occupied_, static_cast<std::size_t>(location.room) * 64);
            result.occupied_ = {std::addressof(first), result.geometry_->height};
        }
        return result;
    }

    std::span<const std::uint64_t> RouteRead::occupied_rows() const {
        if (!indexed_)
            throw std::logic_error("A provisional route cannot borrow an occupancy page.");
        return occupied_;
    }

    std::optional<RouteRead::Item> RouteRead::item(PhysicalSlot slot) const {
        if (slot == no_slot)
            return {};
        if (slot >= item_slots_)
            throw std::logic_error("A route cursor lost its observed Item slot.");
        const auto identity = read_.at(read_.world_.identities_, slot);
        if (!identity.id)
            throw std::logic_error("A route cursor reached a retired observed Item.");
        return Item{{slot, identity.generation},
                    &read_.world_.catalog_.item_at(identity.definition)};
    }

    std::optional<RouteRead::Item> RouteRead::first_item() const {
        return item(first_);
    }

    std::optional<RouteRead::Item> RouteRead::next_item(const Item &previous) const {
        return item(read_.at(read_.world_.board_order_, previous.handle.slot).next);
    }

    std::optional<RouteRead::Item> RouteRead::occupant(std::uint8_t x, std::uint8_t y) const {
        if (!indexed_)
            throw std::logic_error("A provisional route must inspect actual Item rows.");
        if (x >= 64 || y >= occupied_.size() || !(occupied_[y] & (UINT64_C(1) << x)))
            return {};
        const auto slot = read_.at(
            read_.world_.grid_,
            static_cast<std::size_t>(room_) * 4096 + static_cast<std::size_t>(y) * 64 + x
        );
        if (!slot)
            throw std::logic_error("A route occupied bit lost its indexed Item.");
        return item(slot - 1);
    }

    bool RouteRead::held(const Item &value) const {
        return read_.at(read_.world_.holds_, value.handle.slot) != 0;
    }

    GridPoint RouteRead::position(const Item &value) const {
        const auto location = read_.at(read_.world_.locations_, value.handle.slot);
        return {location.x, location.y};
    }

    std::uint64_t RouteRead::order_key(const Item &value) const {
        return read_.at(read_.world_.order_keys_, value.handle.slot);
    }
} // namespace serakki
