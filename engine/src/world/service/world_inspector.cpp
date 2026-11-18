#include "world/service/world_inspector.hpp"
#include "catalog/service/catalog.hpp"
#include "world/service/world.hpp"
#include "world_admission/service/world_admission.hpp"
#include <algorithm>
#include <array>
#include <bit>
#include <boost/unordered/unordered_flat_map.hpp>
#include <functional>
#include <limits>
#include <stdexcept>
#include <vector>

namespace serakki {
    namespace {
        void require(bool admitted, const char *message) {
            if (!admitted)
                throw std::logic_error(message);
        }

        struct Key {
            Identity first = 0;
            std::uint64_t second = 0;
            friend bool operator==(Key, Key) = default;
        };

        struct KeyHash {
            std::size_t operator()(Key value) const noexcept {
                return std::hash<Identity>{}(value.first) ^
                       std::rotl(std::hash<std::uint64_t>{}(value.second), 23);
            }
        };
    } // namespace

    void WorldInspector::inspect(const World &world) {
        const auto point = world.header_.at(0);
        require(
            point.phase == StepPhase::settled && point.job_credit_complete,
            "Inspection requires a settled fixed-step boundary."
        );
        require(
            !point.job_agenda_deferred && !point.timer_agenda_deferred,
            "Settled World retained pending agenda repair."
        );
        static_cast<void>(WorldAdmission::world(world.construction_image(), world.catalog_));
        require(
            point.unsettled_head == no_slot && point.unsettled_tail == no_slot,
            "Settled World retained a provisional Board."
        );

        struct Indexed {
            std::uint32_t value;
            World::LookupRole role;
        };

        boost::unordered_flat_map<Key, Indexed, KeyHash> expected;
        const auto insert = [&](Key key, std::uint32_t value, World::LookupRole role) {
            require(
                expected.emplace(key, Indexed{value, role}).second,
                "Canonical rows contain a duplicate derived index key."
            );
        };
        const auto count = [&](Key key) {
            auto [entry, fresh] = expected.emplace(key, Indexed{0, World::LookupRole::population});
            static_cast<void>(fresh);
            require(
                entry->second.role == World::LookupRole::population &&
                    entry->second.value != UINT32_MAX,
                "Canonical local population lost its exact count domain."
            );
            ++entry->second.value;
        };
        const auto issued = [&](Identity id) {
            require(
                id && id <= world.issuer_.cursor(),
                "Stored role exceeds the bound session cursor."
            );
        };
        std::vector<std::vector<PhysicalSlot>> board_items(point.room_slots),
            owned_rooms(point.item_slots);
        std::vector<std::uint32_t> item_counts(world.catalog_.items().size()),
            group_counts(world.catalog_.groups().size());
        std::vector<std::vector<PhysicalSlot>> counters(world.counters_.size());
        std::vector<bool> members(point.counter_slots, false),
            timer_faults(point.item_slots, false);
        std::vector<PhysicalSlot> conditional;
        std::vector<PhysicalSlot> jobs_by_owner(point.item_slots, no_slot);
        std::uint64_t previous_order = 0;
        bool has_order = false;
        for (auto slot = point.item_head; slot != no_slot; slot = world.item_order_.at(slot).next) {
            const auto order = world.order_keys_.at(slot);
            require(
                (!has_order || order > previous_order) && order < point.next_order_key,
                "Canonical Item order keys lost their lifetime ordering."
            );
            previous_order = order;
            has_order = true;
        }

        for (PhysicalSlot room = 0; room < point.room_slots; ++room) {
            const auto identity = world.room_ids_.at(room);
            if (!identity.id)
                continue;
            issued(identity.id);
            insert({identity.id, 0}, room, World::LookupRole::room);
            const auto address = World::space_address(
                identity.owner,
                world.catalog_.space_at(identity.creating).uid
            );
            insert({address.first, address.second}, room, World::LookupRole::address);
            require(
                !world.room_state_.at(room).unsettled,
                "Settled Space retained provisional row semantics."
            );
        }
        for (PhysicalSlot slot = 0; slot < point.item_slots; ++slot) {
            const auto identity = world.identities_.at(slot);
            if (!identity.id)
                continue;
            issued(identity.id);
            issued(world.revisions_.at(slot));
            if (world.holds_.at(slot))
                issued(world.holds_.at(slot));
            require(identity.generation != 0, "Live physical Item has no lifetime generation.");
            insert({identity.id, 0}, slot, World::LookupRole::item);
            const auto &definition = world.catalog_.item_at(identity.definition);
            ++item_counts.at(identity.definition);
            const auto location = world.locations_.at(slot);
            require(
                location.room < point.room_slots && world.room_ids_.at(location.room).id,
                "Item canonical location lost its live Space row."
            );
            const auto room_id = world.room_ids_.at(location.room).id;
            count({room_id, static_cast<std::uint64_t>(definition.uid) << 2U});
            for (const auto group : definition.indexed_groups) {
                ++group_counts.at(group);
                count(
                    {room_id,
                     (static_cast<std::uint64_t>(world.catalog_.groups()[group]) << 2U) | 2U}
                );
            }
            board_items[location.room].push_back(slot);
            const auto ownership = world.ownership_.at(slot);
            constexpr auto known_presence =
                static_cast<std::uint32_t>(World::ItemOwnership::counters) |
                static_cast<std::uint32_t>(World::ItemOwnership::schedule);
            require(
                (static_cast<std::uint32_t>(ownership.presence) & ~known_presence) == 0U,
                "Item presence contains an unowned flag."
            );
            std::size_t length = 0;
            PhysicalSlot tail = no_slot;
            DefinitionId previous = 0;
            for (auto member = ownership.counter_head; member != no_slot;
                 member = world.counter_members_.at(member).next) {
                require(
                    member < point.counter_slots && !members[member],
                    "Actual Counter member is invalid or owned by two Items."
                );
                members[member] = true;
                const auto entry = world.counter_members_.at(member);
                require(
                    entry.uid > previous,
                    "Actual Counter members lost unique numeric receipt order."
                );
                previous = entry.uid;
                require(
                    entry.counter < counters.size() &&
                        world.catalog_.counters()[entry.counter] == entry.uid,
                    "Settled Counter member lost its dense catalogue binding."
                );
                counters[entry.counter].push_back(slot);
                tail = member;
                ++length;
            }
            require(
                length == ownership.counter_count && tail == ownership.counter_tail &&
                    (!length || (ownership.presence & World::ItemOwnership::counters)),
                "Counter ownership metadata disagrees with actual members."
            );
            if (ownership.presence & World::ItemOwnership::schedule) {
                const auto &timers = definition.intervals;
                require(
                    timers && !timers->empty(),
                    "Settled schedule lost its nonempty timer definition."
                );
                bool fault = false;
                for (const auto &timer : *timers)
                    fault = fault || !timer.uid || !timer.period_ms ||
                            (timer.period_ms &&
                             (*timer.period_ms < 100 || *timer.period_ms > last_identity)) ||
                            !world.catalog_.outcome(timer.outcome).available;
                timer_faults[slot] = fault;
                require(
                    world.timer_state_.at(slot).fault_member == fault,
                    "Timer fault membership disagrees with immutable static headers."
                );
            } else
                require(
                    !world.timer_state_.at(slot).fault_member &&
                        world.timer_state_.at(slot).agenda_position == no_slot,
                    "An Item without a schedule retained an agenda edge."
                );
        }
        for (std::size_t counter = 0; counter < counters.size(); ++counter) {
            std::size_t cursor = 0;
            for (PhysicalSlot slot = 0; slot < point.item_slots; ++slot) {
                const bool present =
                    cursor < counters[counter].size() && counters[counter][cursor] == slot;
                require(
                    world.counters_[counter].presence.at(slot) ==
                        static_cast<std::uint8_t>(present),
                    "Counter presence lane disagrees with actual member ownership."
                );
                cursor += static_cast<std::size_t>(present);
            }
        }
        for (auto member = point.free_counter; member != no_slot;
             member = world.counter_members_.at(member).next) {
            require(
                member < point.counter_slots && !members[member],
                "Counter free list overlaps a live member or cycles."
            );
            members[member] = true;
        }
        require(
            std::ranges::all_of(
                members,
                [](bool member) {
                    return member;
                }
            ),
            "A Counter slot has no live or free owner."
        );
        for (std::size_t definition = 0; definition < item_counts.size(); ++definition)
            require(
                world.item_populations_.at(definition) == item_counts[definition],
                "Global Item population index is stale."
            );
        for (std::size_t group = 0; group < group_counts.size(); ++group)
            require(
                world.group_populations_.at(group) == group_counts[group],
                "Global Group population index is stale."
            );

        for (auto room = point.room_head; room != no_slot;
             room = world.room_state_.at(room).order.next) {
            const auto identity = world.room_ids_.at(room);
            if (identity.owner) {
                const auto owner = expected.find({identity.owner, 0});
                require(
                    owner != expected.end() && owner->second.role == World::LookupRole::item,
                    "Inventory ownership lost its canonical Item."
                );
                owned_rooms[owner->second.value].push_back(room);
            }
        }
        for (PhysicalSlot room = 0; room < point.room_slots; ++room) {
            auto &items = board_items[room];
            std::ranges::sort(items, [&](PhysicalSlot left, PhysicalSlot right) {
                return world.order_keys_.at(left) < world.order_keys_.at(right);
            });
            std::array<std::uint32_t, 4096> grid{};
            std::array<std::uint64_t, 64> bits{};
            const auto state = world.room_state_.at(room);
            if (world.room_ids_.at(room).id) {
                require(
                    state.item_count == items.size() &&
                        state.item_head == (items.empty() ? no_slot : items.front()) &&
                        state.item_tail == (items.empty() ? no_slot : items.back()),
                    "Board local order roots disagree with canonical locations."
                );
                for (std::size_t index = 0; index < items.size(); ++index) {
                    const auto slot = items[index];
                    const auto links = world.board_order_.at(slot);
                    require(
                        links.previous == (index ? items[index - 1] : no_slot) &&
                            links.next == (index + 1 < items.size() ? items[index + 1] : no_slot),
                        "Board order differs from canonical Item order."
                    );
                    const auto location = world.locations_.at(slot);
                    require(
                        location.x < 64 && location.y < 64,
                        "Admitted Item exceeds the physical Board grid."
                    );
                    grid[static_cast<std::size_t>(location.y) * 64 + location.x] = slot + 1;
                    bits[location.y] |= UINT64_C(1) << location.x;
                }
            }
            for (std::size_t cell = 0; cell < grid.size(); ++cell)
                require(
                    world.grid_.at(static_cast<std::size_t>(room) * 4096 + cell) == grid[cell],
                    "Board cell index disagrees with canonical locations."
                );
            for (std::size_t row = 0; row < bits.size(); ++row)
                require(
                    world.occupied_.at(static_cast<std::size_t>(room) * 64 + row) == bits[row],
                    "Board occupancy bits disagree with canonical locations."
                );
        }
        for (PhysicalSlot slot = 0; slot < point.item_slots; ++slot) {
            if (!world.identities_.at(slot).id)
                continue;
            const auto &rooms = owned_rooms[slot];
            const auto ownership = world.ownership_.at(slot);
            require(
                ownership.room_head == (rooms.empty() ? no_slot : rooms.front()) &&
                    ownership.room_tail == (rooms.empty() ? no_slot : rooms.back()),
                "Inventory ownership roots disagree with canonical bindings."
            );
            for (std::size_t index = 0; index < rooms.size(); ++index) {
                const auto links = world.room_state_.at(rooms[index]).owned_order;
                require(
                    links.previous == (index ? rooms[index - 1] : no_slot) &&
                        links.next == (index + 1 < rooms.size() ? rooms[index + 1] : no_slot),
                    "Inventory ownership links disagree with canonical bindings."
                );
            }
        }
        for (PhysicalSlot slot = 0; slot < point.job_slots; ++slot) {
            const auto body = world.job_bodies_.at(slot);
            if (!body.id)
                continue;
            issued(body.id);
            require(
                body.owner < point.item_slots && world.identities_.at(body.owner).id &&
                    jobs_by_owner[body.owner] == no_slot,
                "Paid Job body lost its unique physical owner."
            );
            const auto &recipe = world.catalog_.recipe_at(body.recipe);
            require(
                recipe.owner == world.identities_.at(body.owner).definition &&
                    body.conditional == (recipe.run_while.uid != 0),
                "Paid Job classification disagrees with its actual authored recipe."
            );
            jobs_by_owner[body.owner] = slot;
            insert({body.id, 0}, slot, World::LookupRole::job);
            if (body.conditional)
                conditional.push_back(slot);
        }
        for (PhysicalSlot slot = 0; slot < point.item_slots; ++slot)
            if (world.identities_.at(slot).id)
                require(
                    world.ownership_.at(slot).job == jobs_by_owner[slot],
                    "Item paid-work locator is stale."
                );
        std::ranges::sort(conditional, [&](PhysicalSlot left, PhysicalSlot right) {
            return world.job_bodies_.at(left).id < world.job_bodies_.at(right).id;
        });
        require(
            point.conditional_head == (conditional.empty() ? no_slot : conditional.front()) &&
                point.conditional_tail == (conditional.empty() ? no_slot : conditional.back()),
            "Conditional Job roots disagree with actual classified bodies."
        );
        for (std::size_t index = 0; index < conditional.size(); ++index) {
            const auto links = world.conditional_job_order_.at(conditional[index]);
            require(
                links.previous == (index ? conditional[index - 1] : no_slot) &&
                    links.next ==
                        (index + 1 < conditional.size() ? conditional[index + 1] : no_slot),
                "Conditional Job order lost its exact identity barrier."
            );
        }

        std::size_t actual_entries = 0;
        for (std::size_t cell = 0; cell < point.lookup.capacity; ++cell) {
            const auto actual = world.lookup_cells_.at(point.lookup.offset + cell);
            if (actual.role == World::LookupRole::empty)
                continue;
            ++actual_entries;
            const auto wanted = expected.find({actual.key.first, actual.key.second});
            require(
                wanted != expected.end() && wanted->second.role == actual.role &&
                    wanted->second.value == actual.value,
                "Hash index contains a stale or incorrect identity/address/population entry."
            );
        }
        require(
            actual_entries == expected.size() && actual_entries == point.lookup.size,
            "Hash index entry count disagrees with canonical rows."
        );
        for (const auto &[key, wanted] : expected) {
            const auto actual = world.lookup({key.first, key.second});
            require(
                actual && actual->role == wanted.role && actual->value == wanted.value,
                "Hash probing cannot resolve an expected canonical entry."
            );
        }

        for (const auto kind : {World::Agenda::jobs, World::Agenda::timers}) {
            const auto size = world.agenda_size(kind);
            const auto slots = kind == World::Agenda::jobs ? point.job_slots : point.item_slots;
            std::vector<bool> present(slots, false);
            for (PhysicalSlot position = 0; position < size; ++position) {
                const auto entry = world.agenda_entry(kind, position);
                require(
                    entry.slot < slots && !present[entry.slot] &&
                        world.agenda_position(kind, entry.slot) == position,
                    "Agenda entry or locator lost its unique exact owner."
                );
                present[entry.slot] = true;
                if (kind == World::Agenda::jobs) {
                    const auto body = world.job_bodies_.at(entry.slot);
                    const auto clock = world.job_clocks_.at(entry.slot);
                    const auto due = entry.when - point.timeline_ms;
                    const auto remaining = clock.value - point.timeline_ms;
                    // Jobs complete in fixed 100 ms quanta and are then merged by
                    // identity. A short newborn's eligibility key may round upward
                    // within that same quantum without moving its completion turn.
                    const bool phase = clock.ready ? due == 100
                                                   : remaining > 0 && remaining <= last_identity &&
                                                         due > 0 && due <= last_identity &&
                                                         (due + 99) / 100 == (remaining + 99) / 100;
                    require(
                        body.id == entry.id && body.id && !body.conditional && phase,
                        "Job agenda disagrees with its live unconditional clock."
                    );
                } else {
                    const auto body = world.identities_.at(entry.slot);
                    require(
                        body.id == entry.id && body.id && !timer_faults[entry.slot],
                        "Timer agenda disagrees with its exact live owner."
                    );
                    const auto &timers = world.catalog_.item_at(body.definition).intervals;
                    require(timers && !timers->empty(), "Timer agenda has no authored clock.");
                    auto earliest =
                        world.timers_.at(timers->front().receipt_slot).deadlines.at(entry.slot);
                    for (const auto &timer : *timers) {
                        const auto deadline =
                            world.timers_.at(timer.receipt_slot).deadlines.at(entry.slot);
                        if (std::bit_cast<std::int64_t>(deadline - earliest) < 0)
                            earliest = deadline;
                    }
                    require(entry.when == earliest, "Timer agenda lost its minimum deadline.");
                }
                if (position) {
                    const auto parent = world.agenda_entry(kind, (position - 1) / 2);
                    require(
                        entry.when == parent.when
                            ? entry.id >= parent.id
                            : std::bit_cast<std::int64_t>(entry.when - parent.when) >= 0,
                        "Agenda no longer satisfies its deadline/identity heap order."
                    );
                }
            }
            for (PhysicalSlot slot = 0; slot < slots; ++slot) {
                const bool belongs =
                    kind == World::Agenda::jobs
                        ? world.job_bodies_.at(slot).id && !world.job_bodies_.at(slot).conditional
                        : world.identities_.at(slot).id &&
                              (world.ownership_.at(slot).presence &
                               World::ItemOwnership::schedule) &&
                              !timer_faults[slot];
                require(
                    present[slot] == belongs &&
                        (present[slot] || world.agenda_position(kind, slot) == no_slot),
                    "A live agenda owner is missing or a retired owner retained a locator."
                );
            }
        }
        std::vector<PhysicalSlot> faults;
        for (PhysicalSlot slot = 0; slot < point.item_slots; ++slot)
            if (timer_faults[slot])
                faults.push_back(slot);
        std::ranges::sort(faults, [&](PhysicalSlot left, PhysicalSlot right) {
            return world.identities_.at(left).id < world.identities_.at(right).id;
        });
        require(
            point.timer_fault_head == (faults.empty() ? no_slot : faults.front()) &&
                point.timer_fault_tail == (faults.empty() ? no_slot : faults.back()),
            "Static timer-fault roots disagree with actual headers."
        );
        for (std::size_t index = 0; index < faults.size(); ++index) {
            const auto links = world.timer_state_.at(faults[index]).fault_order;
            require(
                links.previous == (index ? faults[index - 1] : no_slot) &&
                    links.next == (index + 1 < faults.size() ? faults[index + 1] : no_slot),
                "Static timer-fault order lost its exact identity barrier."
            );
        }
        std::vector<bool> free_items(point.item_slots, false), free_rooms(point.room_slots, false),
            free_jobs(point.job_slots, false);
        for (auto slot = point.free_item; slot != no_slot;
             slot = world.ownership_.at(slot).free_next) {
            require(
                slot < point.item_slots && !free_items[slot] && !world.identities_.at(slot).id,
                "Item free list overlaps a live lifetime or cycles."
            );
            free_items[slot] = true;
        }
        for (PhysicalSlot slot = 0; slot < point.item_slots; ++slot) {
            const auto identity = world.identities_.at(slot);
            const bool reusable =
                !identity.id && identity.generation != std::numeric_limits<std::uint32_t>::max();
            require(
                free_items[slot] == reusable,
                "A physical Item slot lost its live/free/exhausted owner."
            );
        }
        for (auto slot = point.free_room; slot != no_slot;
             slot = world.room_state_.at(slot).free_next) {
            require(
                slot < point.room_slots && !free_rooms[slot] && !world.room_ids_.at(slot).id,
                "Space free list overlaps a live binding or cycles."
            );
            free_rooms[slot] = true;
        }
        for (PhysicalSlot slot = 0; slot < point.room_slots; ++slot)
            require(
                free_rooms[slot] == !world.room_ids_.at(slot).id,
                "A physical Space slot has no live or free owner."
            );
        for (auto slot = point.free_job; slot != no_slot;
             slot = world.job_state_.at(slot).free_next) {
            require(
                slot < point.job_slots && !free_jobs[slot] && !world.job_bodies_.at(slot).id,
                "Job free list overlaps paid work or cycles."
            );
            free_jobs[slot] = true;
        }
        for (PhysicalSlot slot = 0; slot < point.job_slots; ++slot)
            require(
                free_jobs[slot] == !world.job_bodies_.at(slot).id,
                "A physical Job slot has no live or free owner."
            );

        std::vector<bool> overrides(point.room_slots, false), transitions(point.room_slots, false);
        PhysicalSlot previous = no_slot, numeric_tail = no_slot;
        Identity numeric_id = 0;
        bool ordinary = false;
        for (auto room = point.atmosphere_head; room != no_slot;
             room = world.atmosphere_order_.at(room).next) {
            require(
                room < point.room_slots && !overrides[room] && world.room_ids_.at(room).id &&
                    world.atmospheres_.at(room).present &&
                    world.atmosphere_order_.at(room).previous == previous,
                "Atmosphere order lost a unique live override."
            );
            overrides[room] = true;
            const auto id = world.room_ids_.at(room).id;
            if (id < UINT32_MAX) {
                require(
                    !ordinary && id > numeric_id,
                    "Atmosphere record lost JavaScript numeric-key ordering."
                );
                numeric_id = id;
                numeric_tail = room;
            } else
                ordinary = true;
            previous = room;
        }
        require(
            previous == point.atmosphere_tail && numeric_tail == point.atmosphere_numeric_tail,
            "Atmosphere order tails disagree with actual overrides."
        );
        previous = no_slot;
        for (auto room = point.transition_head; room != no_slot;
             room = world.transition_order_.at(room).next) {
            require(
                room < point.room_slots && !transitions[room] && overrides[room] &&
                    world.atmospheres_.at(room).from != 0 &&
                    world.transition_order_.at(room).previous == previous,
                "Transition order lost a unique live atmosphere clock."
            );
            transitions[room] = true;
            previous = room;
        }
        require(
            previous == point.transition_tail,
            "Transition tail disagrees with actual active clocks."
        );
        for (PhysicalSlot room = 0; room < point.room_slots; ++room) {
            const auto body = world.atmospheres_.at(room);
            require(
                overrides[room] == body.present && (!body.present || point.has_atmosphere),
                "Atmosphere presence lane disagrees with actual override ownership."
            );
            require(
                transitions[room] == (body.present && body.from != 0),
                "Active atmosphere clock is missing from its transition owner."
            );
        }
    }
} // namespace serakki
