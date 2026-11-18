#include "world/service/world.hpp"
#include "catalog/service/catalog.hpp"
#include "game_error/error/failure.hpp"
#include <algorithm>
#include <bit>
#include <stdexcept>

namespace serakki {
    namespace {
        std::size_t hash_key(Identity first, std::uint64_t second) noexcept {
            auto value = first ^ std::rotl(second, 27);
            value ^= value >> 30U;
            value *= UINT64_C(0xbf58476d1ce4e5b9);
            value ^= value >> 27U;
            value *= UINT64_C(0x94d049bb133111eb);
            return static_cast<std::size_t>(value ^ (value >> 31U));
        }

        std::uint64_t item_population_tag(DefinitionId definition) noexcept {
            return static_cast<std::uint64_t>(definition) << 2U;
        }

        std::uint64_t group_population_tag(DefinitionId group) noexcept {
            return (static_cast<std::uint64_t>(group) << 2U) | UINT64_C(2);
        }

        template <typename T> const T &admitted(const Prepared<T> &value) {
            if (!value)
                throw Failure(FailureCode::runtime, value.error().message);
            return *value;
        }
    } // namespace

    World::World(const Catalog &catalog, IdentityIssuer &issuer)
        : World(catalog, issuer, EmptyWorldTag{}) {
        auto &header = header_.write(0);
        header.clock = admitted(catalog.startup().time);
        header.playlist = catalog.default_playlist().uid;
        header.pending_admission = true;
    }

    World::World(const Catalog &catalog, IdentityIssuer &issuer, EmptyWorldTag)
        : catalog_(catalog), issuer_(issuer), header_(memory_), identities_(memory_),
          locations_(memory_), revisions_(memory_), holds_(memory_), item_order_(memory_),
          order_keys_(memory_), board_order_(memory_), ownership_(memory_),
          counter_members_(memory_), foreign_counters_(memory_), room_ids_(memory_),
          room_state_(memory_), grid_(memory_), occupied_(memory_), lookup_cells_(memory_),
          item_populations_(memory_), group_populations_(memory_), job_bodies_(memory_),
          job_clocks_(memory_), job_state_(memory_), job_agenda_(memory_), timer_agenda_(memory_),
          timer_state_(memory_), conditional_job_order_(memory_), atmospheres_(memory_),
          atmosphere_clocks_(memory_), atmosphere_order_(memory_), transition_order_(memory_) {
        counters_.reserve(catalog.counters().size());
        for (std::size_t i = 0; i < catalog.counters().size(); ++i)
            counters_.emplace_back(memory_);
        std::size_t timer_count = 0;
        for (const auto &item : catalog.items())
            if (item.intervals)
                for (const auto &timer : *item.intervals)
                    if (timer.receipt_slot != missing_catalog_slot)
                        timer_count =
                            std::max(timer_count, static_cast<std::size_t>(timer.receipt_slot) + 1);
        timers_.reserve(timer_count);
        for (std::size_t i = 0; i < timer_count; ++i)
            timers_.emplace_back(memory_);
    }

    WorldRead World::read() const noexcept {
        return WorldRead(*this);
    }

    WorldRead World::read(const ReadFence &fence) const noexcept {
        return WorldRead(*this, &fence);
    }

    WorldRead World::before(const UndoScope &scope) const noexcept {
        return WorldRead(*this, nullptr, &scope);
    }

    void World::touch() {
        ++header_.write(0).writes;
    }

    void World::request_admission() {
        if (!header_.at(0).pending_admission)
            header_.write(0).pending_admission = true;
    }

    std::optional<World::LookupCell> WorldRead::lookup(World::LookupKey key) const {
        const auto root = header().lookup;
        if (!root.capacity)
            return {};
        auto position = hash_key(key.first, key.second) & (root.capacity - 1);
        for (;;) {
            const auto cell = at(world_.lookup_cells_, root.offset + position);
            if (cell.role == World::LookupRole::empty)
                return {};
            if (cell.key == key)
                return cell;
            position = (position + 1) & (root.capacity - 1);
        }
    }

    std::optional<World::LookupCell> World::lookup(LookupKey key) const {
        return read().lookup(key);
    }

    World::LookupKey World::space_address(Identity owner, DefinitionId creating) noexcept {
        return {owner, (static_cast<std::uint64_t>(creating) << 1U) | UINT64_C(1)};
    }

    void World::reserve_index(std::size_t requested) {
        const auto old = header_.at(0).lookup;
        auto capacity = old.capacity ? old.capacity : std::size_t{16};
        while (requested >= capacity - capacity / 4) {
            if (capacity > std::numeric_limits<std::size_t>::max() / 2)
                throw std::bad_alloc();
            capacity *= 2;
        }
        if (capacity == old.capacity)
            return;
        const auto offset = header_.at(0).lookup_high_water;
        if (offset > std::numeric_limits<std::size_t>::max() - capacity)
            throw std::bad_alloc();
        for (std::size_t i = 0; i < capacity; ++i)
            lookup_cells_.write(offset + i) = {};
        for (std::size_t i = 0; i < old.capacity; ++i) {
            const auto cell = lookup_cells_.at(old.offset + i);
            if (cell.role == LookupRole::empty)
                continue;
            auto position = hash_key(cell.key.first, cell.key.second) & (capacity - 1);
            while (lookup_cells_.at(offset + position).role != LookupRole::empty)
                position = (position + 1) & (capacity - 1);
            lookup_cells_.write(offset + position) = cell;
        }
        auto &header = header_.write(0);
        header.lookup = {offset, capacity, old.size};
        header.lookup_high_water = offset + capacity;
    }

    void World::index_insert(LookupKey key, std::uint32_t value, LookupRole role) {
        reserve_index(header_.at(0).lookup.size + 1);
        const auto root = header_.at(0).lookup;
        auto position = hash_key(key.first, key.second) & (root.capacity - 1);
        while (lookup_cells_.at(root.offset + position).role != LookupRole::empty) {
            if (lookup_cells_.at(root.offset + position).key == key)
                throw std::logic_error("Closed World attempted a duplicate identity/address.");
            position = (position + 1) & (root.capacity - 1);
        }
        lookup_cells_.write(root.offset + position) = {key, value, role};
        ++header_.write(0).lookup.size;
    }

    void World::index_erase(LookupKey key) {
        const auto root = header_.at(0).lookup;
        if (!root.capacity)
            throw std::logic_error("Closed World erased an absent index entry.");
        const auto mask = root.capacity - 1;
        auto hole = hash_key(key.first, key.second) & mask;
        while (!(lookup_cells_.at(root.offset + hole).key == key)) {
            if (lookup_cells_.at(root.offset + hole).role == LookupRole::empty)
                throw std::logic_error("Closed World erased an absent index entry.");
            hole = (hole + 1) & mask;
        }
        auto scan = (hole + 1) & mask;
        for (;;) {
            const auto cell = lookup_cells_.at(root.offset + scan);
            if (cell.role == LookupRole::empty)
                break;
            const auto home = hash_key(cell.key.first, cell.key.second) & mask;
            if (((scan - home) & mask) >= ((hole - home) & mask)) {
                lookup_cells_.write(root.offset + hole) = cell;
                hole = scan;
            }
            scan = (scan + 1) & mask;
        }
        lookup_cells_.write(root.offset + hole) = {};
        --header_.write(0).lookup.size;
    }

    void World::change_population_pair(LookupKey key, bool adding) {
        const auto root = header_.at(0).lookup;
        if (root.capacity) {
            auto position = hash_key(key.first, key.second) & (root.capacity - 1);
            for (;;) {
                const auto cell = lookup_cells_.at(root.offset + position);
                if (cell.role == LookupRole::empty)
                    break;
                if (cell.key == key) {
                    if (cell.role != LookupRole::population || !cell.value)
                        throw std::logic_error(
                            "Closed World has an invalid population index entry."
                        );
                    if (!adding && cell.value == 1)
                        index_erase(key);
                    else
                        lookup_cells_.write(root.offset + position).value =
                            adding ? cell.value + 1 : cell.value - 1;
                    return;
                }
                position = (position + 1) & (root.capacity - 1);
            }
        }
        if (!adding)
            throw std::logic_error("Closed World lost a population index entry.");
        index_insert(key, 1, LookupRole::population);
    }

    void World::change_local_population(PhysicalSlot item, PhysicalSlot room, bool adding) {
        const auto &definition = catalog_.item_at(identities_.at(item).definition);
        const auto room_id = room_ids_.at(room).id;
        change_population_pair({room_id, item_population_tag(definition.uid)}, adding);
        for (const auto group : definition.indexed_groups)
            change_population_pair(
                {room_id, group_population_tag(catalog_.groups()[group])},
                adding
            );
        auto &count = room_state_.write(room).item_count;
        if (adding)
            ++count;
        else
            --count;
    }

    void World::change_global_population(CatalogSlot definition_slot, bool adding) {
        auto &count = item_populations_.write(definition_slot);
        if (adding)
            ++count;
        else
            --count;
        for (const auto group : catalog_.item_at(definition_slot).indexed_groups) {
            auto &group_count = group_populations_.write(group);
            if (adding)
                ++group_count;
            else
                --group_count;
        }
    }

    PhysicalSlot World::exact_item(ItemHandle item) const {
        if (!read().live(item))
            throw Failure(FailureTag::item, "The selected Item no longer exists.");
        return item.slot;
    }

    PhysicalSlot World::exact_room(Identity id) const {
        const auto found = read().find_room(id);
        if (!found)
            throw Failure(
                FailureTag::space,
                {{FailureField::space, id}},
                "Space instance is missing."
            );
        return *found;
    }

    void World::assert_placement(
        PhysicalSlot room,
        std::uint64_t x,
        std::uint64_t y,
        PhysicalSlot ignored
    ) const {
        const auto &definition = catalog_.space_at(room_state_.at(room).active);
        if (!definition.contains({x, y}))
            throw Failure(FailureTag::placement, "Item destination is outside the Board.");
        if (!cell_free(room, x, y, ignored))
            throw Failure(FailureTag::placement, "Item destination is occupied.");
    }

    bool World::cell_free(
        PhysicalSlot room,
        std::uint64_t x,
        std::uint64_t y,
        PhysicalSlot ignored
    ) const {
        if (room_state_.at(room).unsettled) {
            for (auto item = room_state_.at(room).item_head; item != no_slot;
                 item = board_order_.at(item).next) {
                const auto location = locations_.at(item);
                if (item != ignored && location.x == x && location.y == y)
                    return false;
            }
            return true;
        }
        const auto occupant = grid_.at(
            static_cast<std::size_t>(room) * 4096 + static_cast<std::size_t>(y) * 64U +
            static_cast<std::size_t>(x)
        );
        return !occupant || occupant - 1 == ignored;
    }

    void World::assert_ancestry(PhysicalSlot item, PhysicalSlot destination) const {
        const auto id = identities_.at(item).id;
        auto room = destination;
        while (room_ids_.at(room).owner) {
            const auto owner = room_ids_.at(room).owner;
            if (owner == id)
                throw Failure(
                    FailureTag::destination,
                    "An Item cannot enter its own Inventory descendant."
                );
            const auto parent = read().find_item(owner);
            if (!parent)
                throw std::logic_error("Closed World contains an orphan Inventory.");
            room = locations_.at(parent->slot).room;
        }
    }

    void World::link_item(PhysicalSlot item, PhysicalSlot room) {
        const auto tail = room_state_.at(room).item_tail;
        PhysicalSlot next = no_slot;
        const auto key = order_keys_.at(item);
        if (tail != no_slot && order_keys_.at(tail) > key) {
            next = room_state_.at(room).item_head;
            while (next != no_slot && order_keys_.at(next) < key)
                next = board_order_.at(next).next;
        }
        const auto previous = next == no_slot ? tail : board_order_.at(next).previous;
        board_order_.write(item) = {previous, next};
        if (previous != no_slot)
            board_order_.write(previous).next = item;
        else
            room_state_.write(room).item_head = item;
        if (next != no_slot)
            board_order_.write(next).previous = item;
        else
            room_state_.write(room).item_tail = item;
        if (!room_state_.at(room).unsettled) {
            const auto location = locations_.at(item);
            grid_.write(
                static_cast<std::size_t>(room) * 4096 + static_cast<std::size_t>(location.y) * 64 +
                location.x
            ) = item + 1;
            occupied_.write(static_cast<std::size_t>(room) * 64 + location.y) |= std::uint64_t{1}
                                                                                 << location.x;
        }
        change_local_population(item, room, true);
    }

    void World::unlink_item(PhysicalSlot item, PhysicalSlot room) {
        const auto order = board_order_.at(item);
        if (order.previous == no_slot)
            room_state_.write(room).item_head = order.next;
        else
            board_order_.write(order.previous).next = order.next;
        if (order.next == no_slot)
            room_state_.write(room).item_tail = order.previous;
        else
            board_order_.write(order.next).previous = order.previous;
        if (!room_state_.at(room).unsettled) {
            const auto location = locations_.at(item);
            grid_.write(
                static_cast<std::size_t>(room) * 4096 + static_cast<std::size_t>(location.y) * 64 +
                location.x
            ) = 0;
            occupied_.write(static_cast<std::size_t>(room) * 64 + location.y) &=
                ~(std::uint64_t{1} << location.x);
        }
        change_local_population(item, room, false);
    }

    void World::write_counter(PhysicalSlot item, CatalogSlot counter, CounterReceipt value) {
        if (counter >= counters_.size() || !value.bounds.admits(value.value))
            throw std::logic_error("Closed World received an invalid Counter receipt.");
        auto &column = counters_[counter];
        if (!column.presence.at(item)) {
            auto head = ownership_.at(item).counter_head;
            PhysicalSlot previous = no_slot;
            const auto uid = catalog_.counters()[counter];
            const auto tail = ownership_.at(item).counter_tail;
            if (tail != no_slot && counter_members_.at(tail).uid < uid) {
                previous = tail;
                head = no_slot;
            } else {
                while (head != no_slot && counter_members_.at(head).uid < uid) {
                    previous = head;
                    head = counter_members_.at(head).next;
                }
            }
            auto member = header_.at(0).free_counter;
            if (member == no_slot) {
                if (header_.at(0).counter_slots == no_slot)
                    throw std::bad_alloc();
                member = header_.write(0).counter_slots++;
            } else
                header_.write(0).free_counter = counter_members_.at(member).next;
            counter_members_.write(member) = {counter, head, uid};
            if (previous == no_slot)
                ownership_.write(item).counter_head = member;
            else
                counter_members_.write(previous).next = member;
            auto &owner = ownership_.write(item);
            if (head == no_slot)
                owner.counter_tail = member;
            ++owner.counter_count;
            owner.presence |= ItemOwnership::counters;
            column.presence.write(item) = 1;
        }
        column.values.write(item) = value.value;
        column.bounds.write(item) = value.bounds;
    }

    void World::erase_counter_members(PhysicalSlot item) {
        auto member = ownership_.at(item).counter_head;
        while (member != no_slot) {
            const auto row = counter_members_.at(member);
            if (row.counter != missing_catalog_slot)
                counters_[row.counter].presence.write(item) = 0;
            counter_members_.write(member).next = header_.at(0).free_counter;
            header_.write(0).free_counter = member;
            member = row.next;
        }
        ownership_.write(item).counter_head = no_slot;
        ownership_.write(item).counter_tail = no_slot;
        ownership_.write(item).counter_count = 0;
    }

    ItemHandle World::create_item(
        CatalogSlot definition_slot,
        Identity space,
        std::uint64_t x,
        std::uint64_t y
    ) {
        const auto room = exact_room(space);
        assert_placement(room, x, y);
        const auto id = issuer_.issue();
        static_cast<void>(catalog_.item_at(definition_slot));
        const auto revision = issuer_.issue();
        return append_birth(definition_slot, room, x, y, id, revision);
    }

    ItemHandle World::append_birth(
        CatalogSlot definition_slot,
        PhysicalSlot room,
        std::uint64_t x,
        std::uint64_t y,
        Identity id,
        Identity revision
    ) {
        const auto &definition = catalog_.item_at(definition_slot);
        admit_birth_headers(definition_slot);
        if (!definition.default_receipts_valid)
            request_admission();
        const auto &intervals = *definition.intervals;
        auto slot = header_.at(0).free_item;
        if (slot == no_slot) {
            if (header_.at(0).item_slots == no_slot)
                throw std::bad_alloc();
            slot = header_.write(0).item_slots++;
        } else
            header_.write(0).free_item = ownership_.at(slot).free_next;
        const auto generation = identities_.at(slot).generation + 1;
        identities_.write(slot) = {id, definition_slot, generation};
        locations_.write(slot) = {room, static_cast<std::uint8_t>(x), static_cast<std::uint8_t>(y)};
        revisions_.write(slot) = revision;
        holds_.write(slot) = 0;
        ownership_.write(slot) = {};
        const auto previous = header_.at(0).item_tail;
        item_order_.write(slot) = {previous, no_slot};
        order_keys_.write(slot) = header_.at(0).next_order_key;
        ++header_.write(0).next_order_key;
        if (previous != no_slot)
            item_order_.write(previous).next = slot;
        else
            header_.write(0).item_head = slot;
        header_.write(0).item_tail = slot;
        index_insert({id, 0}, slot, LookupRole::item);
        link_item(slot, room);
        for (const auto &counter : definition.counters)
            write_initial_counter(slot, counter.counter, counter.receipt);
        if (!intervals.empty()) {
            ownership_.write(slot).presence |= ItemOwnership::schedule;
            for (const auto &timer : intervals) {
                const auto period = admitted(timer.period_ms);
                timers_.at(timer.receipt_slot).deadlines.write(slot) =
                    header_.at(0).timeline_ms + period;
            }
        }
        ++header_.write(0).items;
        change_global_population(definition_slot, true);
        activate_timer_owner(slot);
        touch();
        return {slot, generation};
    }

    void World::admit_birth_headers(CatalogSlot definition_slot) const {
        const auto &intervals = admitted(catalog_.item_at(definition_slot).intervals);
        for (const auto &timer : intervals) {
            static_cast<void>(admitted(timer.uid));
            static_cast<void>(admitted(timer.period_ms));
        }
    }

    Identity World::initialize_space(CatalogSlot definition_slot, Identity owner) {
        const auto &definition = catalog_.space_at(definition_slot);
        if (const auto existing = read().find_address(owner, definition.uid))
            return room_ids_.at(*existing).id;
        std::optional<ItemHandle> owner_handle;
        if (owner) {
            owner_handle = read().find_item(owner);
            if (!owner_handle)
                throw Failure(
                    FailureTag::item,
                    {{FailureField::item_id, owner}},
                    "The selected Item no longer exists."
                );
            if (read().hold(*owner_handle))
                throw Failure(
                    FailureTag::held,
                    {{FailureField::item_id, owner}},
                    "The selected Item is held."
                );
        }
        const auto id = issuer_.issue();
        auto slot = header_.at(0).free_room;
        if (slot == no_slot) {
            if (header_.at(0).room_slots == no_slot)
                throw std::bad_alloc();
            slot = header_.write(0).room_slots++;
        } else
            header_.write(0).free_room = room_state_.at(slot).free_next;
        room_ids_.write(slot) = {id, owner, definition_slot};
        room_state_.write(slot) = {};
        room_state_.write(slot).active = definition_slot;
        const auto previous = header_.at(0).room_tail;
        room_state_.write(slot).order = {previous, no_slot};
        if (previous == no_slot)
            header_.write(0).room_head = slot;
        else
            room_state_.write(previous).order.next = slot;
        header_.write(0).room_tail = slot;
        if (owner_handle) {
            const auto last = ownership_.at(owner_handle->slot).room_tail;
            room_state_.write(slot).owned_order = {last, no_slot};
            if (last == no_slot)
                ownership_.write(owner_handle->slot).room_head = slot;
            else
                room_state_.write(last).owned_order.next = slot;
            ownership_.write(owner_handle->slot).room_tail = slot;
        }
        index_insert({id, 0}, slot, LookupRole::room);
        index_insert(space_address(owner, definition.uid), slot, LookupRole::address);
        ++header_.write(0).rooms;
        touch();
        if (!header_.at(0).current || !definition.initial_board_valid)
            request_admission();
        const auto &board = admitted(definition.board);
        if (!board.empty())
            mark_board_unsettled(slot);
        for (const auto &entry : board)
            static_cast<void>(initial_item(entry.item, slot, entry.cell.x, entry.cell.y));
        if (owner_handle)
            revisions_.write(owner_handle->slot) = issuer_.issue();
        return id;
    }

    void World::relocate_item(ItemHandle item, BoardLocation destination) {
        const auto slot = exact_item(item);
        if (holds_.at(slot))
            throw Failure(
                FailureTag::held,
                {{FailureField::item_id, identities_.at(slot).id}},
                "The selected Item is held."
            );
        if (read().location(item) == destination)
            return;
        const auto room = exact_room(destination.space);
        assert_placement(room, destination.x, destination.y, slot);
        assert_ancestry(slot, room);
        const auto revision = issuer_.issue();
        const auto previous = locations_.at(slot);
        const ItemLocation next{room,
                                static_cast<std::uint8_t>(destination.x),
                                static_cast<std::uint8_t>(destination.y)};
        if (previous.room == room) {
            // Coordinate changes preserve this Board's membership and canonical order.
            if (!room_state_.at(room).unsettled) {
                const auto grid_begin = static_cast<std::size_t>(room) * 4096;
                grid_.write(grid_begin + static_cast<std::size_t>(previous.y) * 64 + previous.x) =
                    0;
                grid_.write(grid_begin + static_cast<std::size_t>(next.y) * 64 + next.x) = slot + 1;
                const auto row_begin = static_cast<std::size_t>(room) * 64;
                occupied_.write(row_begin + previous.y) &= ~(UINT64_C(1) << previous.x);
                occupied_.write(row_begin + next.y) |= UINT64_C(1) << next.x;
            }
        } else
            unlink_item(slot, previous.room);
        locations_.write(slot) = next;
        if (previous.room != room)
            link_item(slot, room);
        revisions_.write(slot) = revision;
        touch();
    }

    void World::revise_item(ItemHandle item) {
        const auto slot = exact_item(item);
        if (holds_.at(slot))
            throw Failure(
                FailureTag::held,
                {{FailureField::item_id, identities_.at(slot).id}},
                "The selected Item is held."
            );
        revisions_.write(slot) = issuer_.issue();
        touch();
    }

    void World::swap_items(ItemHandle source, ItemHandle target) {
        const auto first = exact_item(source);
        const auto second = exact_item(target);
        const auto source_location = locations_.at(first);
        const auto target_location = locations_.at(second);
        if (first == second || source_location.room != target_location.room)
            throw std::logic_error("Swap requires two distinct Items in the same Board.");
        if (holds_.at(first) || holds_.at(second)) {
            const auto held = holds_.at(first) ? first : second;
            throw Failure(
                FailureTag::held,
                {{FailureField::item_id, identities_.at(held).id}},
                "The selected Item is held."
            );
        }
        const auto source_revision = issuer_.issue();
        const auto target_revision = issuer_.issue();
        // The same two cells remain occupied; only their exact occupants change.
        if (!room_state_.at(source_location.room).unsettled) {
            const auto grid_begin = static_cast<std::size_t>(source_location.room) * 4096;
            grid_.write(
                grid_begin + static_cast<std::size_t>(source_location.y) * 64 + source_location.x
            ) = second + 1;
            grid_.write(
                grid_begin + static_cast<std::size_t>(target_location.y) * 64 + target_location.x
            ) = first + 1;
        }
        locations_.write(first) = target_location;
        locations_.write(second) = source_location;
        revisions_.write(first) = source_revision;
        revisions_.write(second) = target_revision;
        touch();
    }

    void World::retire_room(PhysicalSlot room) {
        if (room_state_.at(room).item_head != no_slot)
            throw std::logic_error("Closed World retired an occupied room.");
        if (room_state_.at(room).unsettled)
            clear_board_grid(room);
        unmark_board_unsettled(room);
        const auto identity = room_ids_.at(room);
        const auto state = room_state_.at(room);
        static_cast<void>(clear_atmosphere_at(room));
        index_erase({identity.id, 0});
        index_erase(space_address(identity.owner, catalog_.space_at(identity.creating).uid));
        if (state.order.previous == no_slot)
            header_.write(0).room_head = state.order.next;
        else
            room_state_.write(state.order.previous).order.next = state.order.next;
        if (state.order.next == no_slot)
            header_.write(0).room_tail = state.order.previous;
        else
            room_state_.write(state.order.next).order.previous = state.order.previous;
        if (header_.at(0).previous == identity.id)
            header_.write(0).previous = 0;
        if (header_.at(0).current == identity.id) {
            const auto home = read().find_address(0, catalog_.startup().current_space.uid);
            if (!home)
                throw std::logic_error("Closed World lost its initialized home.");
            header_.write(0).current = room_ids_.at(*home).id;
        }
        room_ids_.write(room).id = 0;
        room_state_.write(room).free_next = header_.at(0).free_room;
        header_.write(0).free_room = room;
        --header_.write(0).rooms;
    }

    RetiredItems World::retire_item_tree(ItemHandle item) {
        const auto root = exact_item(item);
        const auto root_id = identities_.at(root).id;
        if (holds_.at(root))
            throw Failure(
                FailureTag::held,
                {{FailureField::item_id, root_id}},
                "The selected Item is held."
            );
        return force_retire_item_tree(item);
    }

    std::expected<ReplacementResult, ReplacementBlock>
    World::replace_item(ItemHandle source, CatalogReference replacement) {
        const auto slot = exact_item(source);
        if (holds_.at(slot))
            return std::unexpected(ReplacementBlock::held);
        auto captured = read().capture(source);
        const auto point = captured.location;
        const auto id = issuer_.issue();
        if (!replacement.found())
            throw Failure(
                FailureTag::item,
                {{FailureField::item_uid, replacement.uid}},
                "Item definition is missing."
            );
        static_cast<void>(catalog_.item_at(replacement.slot));
        const auto revision = issuer_.issue();
        if (point.x > UINT8_MAX || point.y > UINT8_MAX)
            throw Failure(
                FailureCode::runtime,
                "Fresh Item position exceeds admitted Board storage."
            );
        admit_birth_headers(replacement.slot);
        const auto room = exact_room(point.space);
        // Containment is acyclic, so retiring Self cannot remove another occupant
        // in its containing Board. This admission follows actual birth issuance.
        if (!catalog_.space_at(room_state_.at(room).active).contains({point.x, point.y}) ||
            !cell_free(room, point.x, point.y, slot))
            return std::unexpected(ReplacementBlock::placement);
        ReplacementResult result;
        result.retired = force_retire_item_tree(source, std::move(captured));
        result.successor = append_birth(replacement.slot, room, point.x, point.y, id, revision);
        return result;
    }

    RetiredItems
    World::force_retire_item_tree(ItemHandle item, std::optional<CapturedItem> root_capture) {
        const auto root = exact_item(item);
        RetiredItems result;
        const auto original_current = header_.at(0).current;
        std::vector<PhysicalSlot> rooms;

        struct Removal {
            std::uint64_t order;
            CapturedItem value;
        };

        std::vector<Removal> descendants;
        const auto retire = [&](PhysicalSlot slot, bool is_root) {
            auto captured = is_root && root_capture
                                ? std::move(*root_capture)
                                : read().capture({slot, identities_.at(slot).generation});
            if (is_root)
                result.items.push_back(std::move(captured));
            else
                descendants.push_back({order_keys_.at(slot), std::move(captured)});
            auto room = ownership_.at(slot).room_head;
            while (room != no_slot) {
                rooms.push_back(room);
                room = room_state_.at(room).owned_order.next;
            }
            const auto location = locations_.at(slot);
            if (const auto job = read().item_job({slot, identities_.at(slot).generation})) {
                result.aborted_jobs.push_back(
                    {read().job(*job),
                     room_ids_.at(location.room).id,
                     catalog_.item_at(identities_.at(slot).definition).uid}
                );
                static_cast<void>(erase_job(*job));
            }
            unlink_item(slot, location.room);
            const auto order = item_order_.at(slot);
            if (order.previous == no_slot)
                header_.write(0).item_head = order.next;
            else
                item_order_.write(order.previous).next = order.next;
            if (order.next == no_slot)
                header_.write(0).item_tail = order.previous;
            else
                item_order_.write(order.next).previous = order.previous;
            change_global_population(identities_.at(slot).definition, false);
            deactivate_timer_owner(slot);
            index_erase({identities_.at(slot).id, 0});
            identities_.write(slot).id = 0;
            erase_counter_members(slot);
            holds_.write(slot) = 0;
            if (identities_.at(slot).generation != std::numeric_limits<std::uint32_t>::max()) {
                ownership_.write(slot).free_next = header_.at(0).free_item;
                header_.write(0).free_item = slot;
            }
            --header_.write(0).items;
        };
        retire(root, true);
        for (std::size_t i = 0; i < rooms.size(); ++i) {
            const auto room = rooms[i];
            while (room_state_.at(room).item_head != no_slot)
                retire(room_state_.at(room).item_head, false);
            retire_room(room);
        }
        std::ranges::sort(descendants, {}, &Removal::order);
        result.items.reserve(1 + descendants.size());
        for (auto &entry : descendants)
            result.items.push_back(std::move(entry.value));
        if (original_current != header_.at(0).current) {
            result.evacuated_from = original_current;
            result.evacuated_to = header_.at(0).current;
        }
        touch();
        return result;
    }

    bool World::change_counter(ItemHandle item, CatalogSlot counter, CounterNumber delta) {
        const auto slot = exact_item(item);
        if (holds_.at(slot))
            throw Failure(
                FailureTag::held,
                {{FailureField::item_id, identities_.at(slot).id}},
                "The selected Item is held."
            );
        const auto previous = read().counter(item, counter);
        if (!previous)
            return false;
        const auto value = previous->bounds.apply(previous->value, delta);
        if (value == previous->value)
            return false;
        const auto revision = issuer_.issue();
        counters_[counter].values.write(slot) = value;
        revisions_.write(slot) = revision;
        touch();
        return true;
    }

    void World::transfer_counter(ItemHandle item, CatalogSlot counter, CounterReceipt value) {
        const auto slot = exact_item(item);
        if (holds_.at(slot))
            throw Failure(
                FailureTag::held,
                {{FailureField::item_id, identities_.at(slot).id}},
                "The selected Item is held."
            );
        if (read().counter(item, counter) == value)
            return;
        write_counter(slot, counter, value);
        touch();
    }

    Identity World::acquire_hold(ItemHandle item) {
        const auto slot = exact_item(item);
        if (holds_.at(slot))
            return 0;
        const auto hold = issuer_.issue();
        holds_.write(slot) = hold;
        touch();
        return hold;
    }

    bool World::release_hold(Identity id, Identity hold) {
        const auto item = read().find_item(id);
        if (!item || !hold || holds_.at(item->slot) != hold)
            return false;
        holds_.write(item->slot) = 0;
        touch();
        return true;
    }

    void World::acknowledge_entry() {
        if (!header_.at(0).entry_seen) {
            header_.write(0).entry_seen = true;
            touch();
        }
    }

    void World::set_speed_up(bool enabled) {
        if (header_.at(0).speed_up != enabled) {
            header_.write(0).speed_up = enabled;
            touch();
        }
    }

    void World::acknowledge_cheats() {
        if (!header_.at(0).cheats_ever_enabled) {
            header_.write(0).cheats_ever_enabled = true;
            touch();
        }
    }

    void World::assign_time(Clock time) {
        if (header_.at(0).clock != time) {
            header_.write(0).clock = time;
            touch();
        }
    }

    void World::assign_playlist(DefinitionId playlist) {
        if (header_.at(0).playlist != playlist) {
            header_.write(0).playlist = playlist;
            if (playlist && !catalog_.has_playlist(playlist))
                request_admission();
            touch();
        }
    }

    void World::navigate(Identity space) {
        static_cast<void>(exact_room(space));
        if (header_.at(0).current != space) {
            header_.write(0).current = space;
            touch();
        }
    }

    void World::settle_history(Identity original) {
        const auto current = header_.at(0).current;
        if (original != current && original && read().find_room(original)) {
            header_.write(0).previous = original;
            touch();
        }
    }

    PhysicalSlot WorldRead::first_counter(ItemHandle item) const {
        return at(world_.ownership_, item.slot).counter_head;
    }

    PhysicalSlot WorldRead::next_counter(PhysicalSlot member) const {
        return at(world_.counter_members_, member).next;
    }

    NamedCounter WorldRead::counter_member(ItemHandle item, PhysicalSlot member) const {
        const auto row = at(world_.counter_members_, member);
        if (row.counter == missing_catalog_slot)
            return {row.uid, at(world_.foreign_counters_, member)};
        const auto &column = world_.counters_[row.counter];
        return {row.uid, {at(column.values, item.slot), at(column.bounds, item.slot)}};
    }

    bool WorldRead::has_schedule(ItemHandle item) const {
        return (at(world_.ownership_, item.slot).presence & World::ItemOwnership::schedule) != 0;
    }

    CapturedItem WorldRead::capture(ItemHandle item) const {
        CapturedItem captured{item_id(item),
                              revision(item),
                              hold(item),
                              item_definition(item),
                              location(item),
                              {},
                              {}};
        const auto ownership = at(world_.ownership_, item.slot);
        if (ownership.presence & World::ItemOwnership::counters) {
            captured.counters.emplace();
            captured.counters->reserve(ownership.counter_count);
            for (auto member = ownership.counter_head; member != no_slot;
                 member = next_counter(member))
                captured.counters->push_back(counter_member(item, member));
        }
        if (ownership.presence & World::ItemOwnership::schedule) {
            captured.schedule.emplace();
            const auto definition_slot = item_definition_slot(item);
            const auto count = world_.catalog_.item_at(definition_slot).interval_receipts.size();
            captured.schedule->reserve(count);
            for (CatalogSlot ordinal = 0; ordinal < count; ++ordinal) {
                const auto &timer = world_.catalog_.interval_at_receipt(definition_slot, ordinal);
                captured.schedule->push_back(
                    {admitted(timer.uid),
                     timer_remaining_at(
                         item,
                         at(world_.timers_.at(timer.receipt_slot).deadlines, item.slot)
                     )}
                );
            }
        }
        return captured;
    }

    Clock WorldRead::time() const {
        return header().clock;
    }

    Identity WorldRead::current_space() const {
        return header().current;
    }

    Identity WorldRead::previous_space() const {
        return header().previous;
    }

    DefinitionId WorldRead::playlist() const {
        return header().playlist;
    }

    bool WorldRead::entry_seen() const {
        return header().entry_seen;
    }

    bool WorldRead::cheats_ever_enabled() const {
        return header().cheats_ever_enabled;
    }

    bool WorldRead::speed_up() const {
        return header().speed_up;
    }

    std::uint64_t WorldRead::mutation_stamp() const {
        return header().writes;
    }

    std::size_t WorldRead::item_count() const {
        return header().items;
    }

    std::size_t WorldRead::room_count() const {
        return header().rooms;
    }

    bool WorldRead::population_selected(const Selector &selector, ItemHandle item) const {
        switch (selector.kind) {
        case SelectorKind::any:
            return true;
        case SelectorKind::item:
            return selector.definition.found() &&
                   item_definition_slot(item) == selector.definition.slot;
        case SelectorKind::group: {
            if (!selector.definition.found())
                return false;
            const auto &groups = world_.catalog_.item_at(item_definition_slot(item)).indexed_groups;
            return std::ranges::binary_search(groups, selector.definition.slot);
        }
        }
        std::unreachable();
    }

    std::uint64_t
    WorldRead::population_count(const Selector &selector, Reach reach, BoardLocation origin) const {
        if (selector.kind != SelectorKind::any && !selector.definition.found())
            return 0;
        if (reach == Reach::world) {
            switch (selector.kind) {
            case SelectorKind::any:
                return header().items;
            case SelectorKind::item:
                return at(world_.item_populations_, selector.definition.slot);
            case SelectorKind::group:
                return at(world_.group_populations_, selector.definition.slot);
            }
            std::unreachable();
        }
        const auto room = find_room(origin.space);
        if (!room)
            return 0;
        if (!board_indexed(*room) && reach != Reach::board) {
            std::uint64_t count = 0;
            for (auto item = first_item(*room); item.slot != no_slot;
                 item = next_local_item(item)) {
                if (!population_selected(selector, item))
                    continue;
                const auto point = location(item);
                const auto dx = origin.x > point.x ? origin.x - point.x : point.x - origin.x;
                const auto dy = origin.y > point.y ? origin.y - point.y : point.y - origin.y;
                const auto distance = std::max(dx, dy);
                const bool matches = reach == Reach::self       ? distance == 0
                                     : reach == Reach::away     ? distance != 0
                                     : reach == Reach::adjacent ? distance == 1
                                     : reach == Reach::two      ? distance == 2
                                                                : distance != 0 && distance <= 2;
                count += static_cast<std::uint64_t>(matches);
            }
            return count;
        }
        if (reach == Reach::board || reach == Reach::away) {
            std::uint64_t count = 0;
            switch (selector.kind) {
            case SelectorKind::any:
                count = at(world_.room_state_, *room).item_count;
                break;
            case SelectorKind::item: {
                const auto found = lookup(
                    {origin.space,
                     item_population_tag(world_.catalog_.item_at(selector.definition.slot).uid)}
                );
                if (found)
                    count = found->value;
                break;
            }
            case SelectorKind::group: {
                const auto found = lookup(
                    {origin.space,
                     group_population_tag(world_.catalog_.groups()[selector.definition.slot])}
                );
                if (found)
                    count = found->value;
                break;
            }
            }
            if (reach == Reach::away && origin.x < 64 && origin.y < 64) {
                const auto self = occupant_at(
                    *room,
                    static_cast<std::uint8_t>(origin.x),
                    static_cast<std::uint8_t>(origin.y)
                );
                if (self && population_selected(selector, *self))
                    --count;
            }
            return count;
        }
        if (reach == Reach::self) {
            if (origin.x >= 64 || origin.y >= 64)
                return 0;
            const auto self = occupant_at(
                *room,
                static_cast<std::uint8_t>(origin.x),
                static_cast<std::uint8_t>(origin.y)
            );
            return self && population_selected(selector, *self) ? 1 : 0;
        }

        const std::uint64_t radius = reach == Reach::adjacent ? 1 : 2;
        if (origin.x > 63 + radius || origin.y > 63 + radius)
            return 0;
        const auto first_x = origin.x > radius ? origin.x - radius : 0;
        const auto first_y = origin.y > radius ? origin.y - radius : 0;
        const auto last_x = std::min(UINT64_C(63), origin.x + radius);
        const auto last_y = std::min(UINT64_C(63), origin.y + radius);
        const auto horizontal = (~UINT64_C(0) << first_x) & (~UINT64_C(0) >> (63 - last_x));
        std::uint64_t count = 0;
        for (auto y = first_y; y <= last_y; ++y) {
            auto bits = occupied_row(*room, static_cast<std::uint8_t>(y)) & horizontal;
            while (bits) {
                const auto x = static_cast<std::uint8_t>(std::countr_zero(bits));
                bits &= bits - 1;
                const auto dx = origin.x > x ? origin.x - x : x - origin.x;
                const auto dy = origin.y > y ? origin.y - y : y - origin.y;
                const auto distance = std::max(dx, dy);
                if (!distance || (reach == Reach::two && distance != 2))
                    continue;
                const auto slot =
                    at(world_.grid_,
                       static_cast<std::size_t>(*room) * 4096 + static_cast<std::size_t>(y) * 64 +
                           x);
                if (slot && population_selected(selector, handle(slot - 1)))
                    ++count;
            }
        }
        return count;
    }

    bool WorldRead::live(ItemHandle item) const {
        if (item.slot == no_slot || item.slot >= header().item_slots)
            return false;
        const auto identity = at(world_.identities_, item.slot);
        return identity.id && identity.generation == item.generation;
    }

    ItemHandle WorldRead::handle(PhysicalSlot slot) const {
        return slot == no_slot ? ItemHandle{}
                               : ItemHandle{slot, at(world_.identities_, slot).generation};
    }

    std::optional<ItemHandle> WorldRead::find_item(Identity id) const {
        const auto found = lookup({id, 0});
        if (!found || found->role != World::LookupRole::item)
            return {};
        return handle(found->value);
    }

    std::optional<PhysicalSlot> WorldRead::find_room(Identity id) const {
        const auto found = lookup({id, 0});
        if (!found || found->role != World::LookupRole::room)
            return {};
        return found->value;
    }

    std::optional<PhysicalSlot>
    WorldRead::find_address(Identity owner, DefinitionId creating) const {
        const auto found = lookup(World::space_address(owner, creating));
        return found ? std::optional(found->value) : std::nullopt;
    }

    Identity WorldRead::item_id(ItemHandle item) const {
        return live(item) ? at(world_.identities_, item.slot).id : 0;
    }

    std::uint64_t WorldRead::item_order_key(ItemHandle item) const {
        if (!live(item))
            throw std::logic_error("Stale Item order read.");
        return at(world_.order_keys_, item.slot);
    }

    CatalogSlot WorldRead::item_definition_slot(ItemHandle item) const {
        if (!live(item))
            throw std::logic_error("Stale Item handle read.");
        return at(world_.identities_, item.slot).definition;
    }

    DefinitionId WorldRead::item_definition(ItemHandle item) const {
        return world_.catalog_.item_at(item_definition_slot(item)).uid;
    }

    Identity WorldRead::revision(ItemHandle item) const {
        if (!live(item))
            throw std::logic_error("Stale Item revision read.");
        return at(world_.revisions_, item.slot);
    }

    Identity WorldRead::hold(ItemHandle item) const {
        if (!live(item))
            throw std::logic_error("Stale Item hold read.");
        return at(world_.holds_, item.slot);
    }

    BoardLocation WorldRead::location(ItemHandle item) const {
        if (!live(item))
            throw std::logic_error("Stale Item location read.");
        const auto location = at(world_.locations_, item.slot);
        return {room_id(location.room), location.x, location.y};
    }

    std::optional<CounterReceipt> WorldRead::counter(ItemHandle item, CatalogSlot counter) const {
        if (!has_counter(item, counter))
            return {};
        const auto &column = world_.counters_[counter];
        return CounterReceipt{at(column.values, item.slot), at(column.bounds, item.slot)};
    }

    bool WorldRead::has_counter(ItemHandle item, CatalogSlot counter) const {
        return live(item) && counter < world_.counters_.size() &&
               at(world_.counters_[counter].presence, item.slot) != 0;
    }

    std::optional<CounterNumber>
    WorldRead::counter_value(ItemHandle item, CatalogSlot counter) const {
        return has_counter(item, counter)
                   ? std::optional(at(world_.counters_[counter].values, item.slot))
                   : std::nullopt;
    }

    ItemHandle WorldRead::first_item() const {
        return handle(header().item_head);
    }

    ItemHandle WorldRead::next_item(ItemHandle item) const {
        return handle(at(world_.item_order_, item.slot).next);
    }

    ItemHandle WorldRead::first_item(PhysicalSlot room) const {
        return handle(at(world_.room_state_, room).item_head);
    }

    ItemHandle WorldRead::next_local_item(ItemHandle item) const {
        return handle(at(world_.board_order_, item.slot).next);
    }

    std::optional<ItemHandle>
    WorldRead::occupant(Identity room, std::uint64_t x, std::uint64_t y) const {
        const auto slot = find_room(room);
        if (!slot)
            return {};
        if (!board_indexed(*slot)) {
            for (auto item = first_item(*slot); item.slot != no_slot;
                 item = next_local_item(item)) {
                const auto point = location(item);
                if (point.x == x && point.y == y)
                    return item;
            }
            return {};
        }
        if (x >= 64 || y >= 64)
            return {};
        return occupant_at(*slot, static_cast<std::uint8_t>(x), static_cast<std::uint8_t>(y));
    }

    std::optional<ItemHandle>
    WorldRead::occupant_at(PhysicalSlot room, std::uint8_t x, std::uint8_t y) const {
        if (room == no_slot || !room_id(room))
            return {};
        if (!board_indexed(room))
            return occupant(room_id(room), x, y);
        if (x >= 64 || y >= 64)
            return {};
        const auto value =
            at(world_.grid_,
               static_cast<std::size_t>(room) * 4096 + static_cast<std::size_t>(y) * 64 + x);
        return value ? std::optional(handle(value - 1)) : std::nullopt;
    }

    std::uint64_t WorldRead::occupied_row(PhysicalSlot room, std::uint8_t y) const {
        if (room != no_slot && room_id(room) && !board_indexed(room)) {
            std::uint64_t bits = 0;
            for (auto item = first_item(room); item.slot != no_slot; item = next_local_item(item)) {
                const auto point = location(item);
                if (point.y == y && point.x < 64)
                    bits |= UINT64_C(1) << point.x;
            }
            return bits;
        }
        return room == no_slot || y >= 64 || !room_id(room)
                   ? 0
                   : at(world_.occupied_, static_cast<std::size_t>(room) * 64 + y);
    }

    bool WorldRead::board_indexed(PhysicalSlot room) const {
        return room != no_slot && room_id(room) && !at(world_.room_state_, room).unsettled;
    }

    bool WorldRead::cell_matches(
        PhysicalSlot room,
        std::uint64_t x,
        std::uint64_t y,
        const Selector &selector
    ) const {
        if (room == no_slot || !room_id(room))
            return false;
        if (board_indexed(room)) {
            const auto item = occupant(room_id(room), x, y);
            return item && population_selected(selector, *item);
        }
        for (auto item = first_item(room); item.slot != no_slot; item = next_local_item(item)) {
            const auto point = location(item);
            if (point.x == x && point.y == y && population_selected(selector, item))
                return true;
        }
        return false;
    }

    Identity WorldRead::room_id(PhysicalSlot room) const {
        return at(world_.room_ids_, room).id;
    }

    Identity WorldRead::room_owner(PhysicalSlot room) const {
        return at(world_.room_ids_, room).owner;
    }

    DefinitionId WorldRead::room_creating_definition(PhysicalSlot room) const {
        return world_.catalog_.space_at(at(world_.room_ids_, room).creating).uid;
    }

    CatalogSlot WorldRead::room_active_definition(PhysicalSlot room) const {
        return at(world_.room_state_, room).active;
    }

    CatalogReference WorldRead::effective_atmosphere(PhysicalSlot room) const {
        const auto state = at(world_.atmospheres_, room);
        if (state.present)
            return {world_.catalog_.atmospheres()[state.target].uid, state.target};
        return world_.catalog_.space_at(room_active_definition(room)).atmosphere;
    }

    std::uint64_t WorldRead::timer_remaining(ItemHandle item, CatalogSlot receipt) const {
        const auto &timer =
            world_.catalog_.interval_at_receipt(item_definition_slot(item), receipt);
        return timer_remaining_at(
            item,
            at(world_.timers_.at(timer.receipt_slot).deadlines, item.slot)
        );
    }

    std::uint64_t WorldRead::timer_remaining_at(ItemHandle item, std::uint64_t deadline) const {
        const auto &point = header();
        auto now = point.timeline_ms;
        const auto id = item_id(item);
        if (id <= point.cohort_cursor &&
            (point.phase == StepPhase::jobs ||
             (point.phase == StepPhase::intervals && id > point.timer_frontier)))
            now -= 100;
        const auto remaining = deadline - now;
        return remaining <= last_identity ? remaining : 0;
    }

    PhysicalSlot WorldRead::first_room() const {
        return header().room_head;
    }

    PhysicalSlot WorldRead::next_room(PhysicalSlot room) const {
        return at(world_.room_state_, room).order.next;
    }
} // namespace serakki
