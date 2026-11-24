/* long-file: 283 lines; one command presentation shares record order, origin resolution and audio limits. */
#include "presentation/fn/collect.hpp"

#include "board-location/schema/location.hpp"
#include "detail-subject/schema/subject.hpp"
#include "flat-map/fn/edit.hpp"
#include "flat-map/fn/find.hpp"
#include "flat-map/schema/map.hpp"
#include "identity/schema/identity.hpp"
#include "item-state/schema/item_state.hpp"
#include "item/fn/find.hpp"
#include "item/schema/items.hpp"
#include "presentation-fact/constant/limit.hpp"
#include "presentation-fact/schema/audio.hpp"
#include "presentation-fact/schema/cue.hpp"
#include "presentation-fact/schema/fact.hpp"
#include "presentation-fact/schema/job_started.hpp"
#include "presentation-fact/schema/material_consumed.hpp"
#include "presentation-fact/schema/move_contact.hpp"
#include "presentation-fact/schema/origin.hpp"
#include "presentation-fact/schema/payload.hpp"
#include "presentation-fact/schema/placement.hpp"
#include "presentation-fact/schema/sound.hpp"
#include "presentation/schema/command.hpp"
#include "presentation/schema/delta.hpp"
#include "presentation/schema/scratch.hpp"
#include "presentation/schema/state.hpp"
#include "record/schema/records.hpp"
#include "slot/schema/slot.hpp"

#include <algorithm>
#include <array>
#include <cstddef>
#include <cstdint>
#include <optional>
#include <span>
#include <type_traits>
#include <utility>
#include <variant>
#include <vector>

namespace serakki::presentation {

    using serakki::counter::record::CounterChangeRecord;
    using serakki::identity::Identity;
    using serakki::item::Items;
    using serakki::item::record::ConsumeRecord;
    using serakki::item::record::DisappearRecord;
    using serakki::item::record::InteractionRecord;
    using serakki::item::record::MoveRecord;
    using serakki::item::record::PlaceRecord;
    using serakki::item::record::RemoveRecord;
    using serakki::item::record::SpawnRecord;
    using serakki::item::record::SwapRecord;
    using serakki::job::record::JobRecord;
    using serakki::slot::Slot;
    using serakki::space::record::NavigationRecord;

    using BoardLocation = serakki::board::location::Location;
    using fact::Audio;
    using fact::Cue;
    using fact::JobStarted;
    using fact::MaterialConsumed;
    using fact::MoveContact;
    using fact::Origin;
    using fact::Payload;
    using fact::Placement;
    using fact::Sound;

    namespace {

        /*
         * The first mutation record for a needed Item carries its pre-command cell.
         * If the command left it in place, the live Item still supplies that cell.
         */
        void resolve_origins(const Items &items, const serakki::record::Records &records, Scratch &scratch) {
            auto &old_locations = scratch.old_locations;
            flat_map::clear(old_locations);
            auto &origins = scratch.origins;
            if (origins.empty()) {
                return;
            }
            std::ranges::sort(origins);
            origins.erase(std::ranges::unique(origins).begin(), origins.end());
            flat_map::reserve(old_locations, origins.size());
            const auto record_first = [&](Identity id, BoardLocation location) {
                if (std::ranges::binary_search(origins, id)) {
                    (void)flat_map::try_emplace(old_locations, id, location);
                }
            };
            const std::size_t record_count = records.entries.size();
            for (std::size_t index = 0; index < record_count && old_locations.entry_count < origins.size(); ++index) {
                const auto &record = records.entries[index];
                if (std::holds_alternative<CounterChangeRecord>(record)) {
                    continue;
                }
                if (const auto *move = std::get_if<MoveRecord>(&record)) {
                    record_first(move->item, move->previous);
                } else if (const auto *placement = std::get_if<PlaceRecord>(&record)) {
                    record_first(placement->item, placement->previous);
                } else if (const auto *swap = std::get_if<SwapRecord>(&record)) {
                    record_first(swap->source, swap->source_loc);
                    record_first(swap->target, swap->target_loc);
                } else if (const auto *removal = std::get_if<RemoveRecord>(&record)) {
                    const auto &capture = records.captures[removal->capture];
                    record_first(capture.id, capture.location);
                }
            }
            if (old_locations.entry_count < origins.size()) {
                for (Identity id : origins) {
                    if (flat_map::find(old_locations, id)) {
                        continue;
                    }
                    if (const Slot slot = serakki::item::find(items, id); slot != slot::kNoSlot) {
                        flat_map::insert_or_assign(old_locations, id, items.locations[slot]);
                    }
                }
            }
        }

    } // namespace

    void collect(
        const State &state,
        const Items &items,
        Identity space,
        const Command &command,
        Scratch &scratch,
        Delta &delta
    ) {
        resolve_origins(items, command.records, scratch);
        const auto old_location = [&](Identity id) -> std::optional<BoardLocation> {
            if (id == 0 || id > command.base_cursor) {
                return {};
            }
            if (const auto *location = flat_map::find(scratch.old_locations, id)) {
                return *location;
            }
            return {};
        };

        auto &moved_items = scratch.moved_items;
        if (moved_items.size() > 1) {
            std::ranges::sort(moved_items);
            moved_items.erase(std::ranges::unique(moved_items).begin(), moved_items.end());
        }
        const auto was_moved = [&](Identity id) noexcept {
            return !moved_items.empty() && std::ranges::binary_search(moved_items, id);
        };

        const auto &subject = delta.subject ? *delta.subject : state.subject;
        const Identity watched = subject.removed ? 0 : subject.item_id;
        const std::size_t pending_facts = state.facts.size();
        const auto append = [&](Identity fact_space, Payload payload) {
            if (pending_facts + delta.facts.size() == fact::kLimit) {
                delta.facts.clear();
                delta.reset = true;
            } else if (!delta.reset) {
                delta.facts.push_back({command.sequence, fact_space, std::move(payload)});
            }
        };

        std::array<Cue, 11> cues{};
        std::size_t cue_count = 0;
        const auto add_cue = [&](Sound sound,
                                 std::uint8_t strength_quarters = Audio::kBaseStrengthQuarters,
                                 unsigned priority = 2) {
            for (std::size_t index = 0; index < cue_count; ++index) {
                auto &cue = cues[index];
                if (cue.sound == sound) {
                    cue.strength_quarters =
                        static_cast<std::uint8_t>(std::min(12, std::max(cue.strength_quarters, strength_quarters) + 1));
                    return;
                }
            }
            cues[cue_count++] = {sound, strength_quarters, priority};
        };

        for (std::uint32_t index : command.published) {
            const auto &record = command.records.entries[index];
            if (std::holds_alternative<CounterChangeRecord>(record)) {
                continue;
            }
            std::visit(
                [&](const auto &entry) {
                    using Type = std::decay_t<decltype(entry)>;
                    if constexpr (std::is_same_v<Type, JobRecord>) {
                        if (entry.space != space) {
                            return;
                        }
                        if (entry.kind == JobRecord::Kind::started) {
                            if (state.watch && entry.owner == watched) {
                                append(space, JobStarted{entry.owner, entry.recipe_uid});
                            }
                            add_cue(Sound::job_started);
                        } else if (entry.kind == JobRecord::Kind::completed) {
                            add_cue(Sound::job_completed, 8, 3);
                        } else {
                            add_cue(Sound::job_aborted, 8, 3);
                        }
                    } else if constexpr (std::is_same_v<Type, ConsumeRecord>) {
                        if (entry.space != space) {
                            return;
                        }
                        append(space, MaterialConsumed{entry.source, entry.consumer, entry.item_uid});
                        add_cue(Sound::item_consumed);
                    } else if constexpr (std::is_same_v<Type, InteractionRecord>) {
                        if (entry.space != space) {
                            return;
                        }
                        if (entry.via_move) {
                            const auto source = old_location(entry.source);
                            const auto target = old_location(entry.target).value_or(entry.target_loc);
                            if (source && target.space) {
                                append(
                                    space,
                                    MoveContact{{entry.source, entry.source_uid, *source},
                                                {entry.target, entry.target_uid, target}}
                                );
                            }
                        }
                        add_cue(Sound::item_interacted, 8, 3);
                    } else if constexpr (std::is_same_v<Type, PlaceRecord> || std::is_same_v<Type, SpawnRecord>) {
                        if (entry.location.space != space) {
                            return;
                        }
                        const auto origin = entry.origin ? old_location(entry.origin) : std::nullopt;
                        append(
                            space,
                            Placement{
                                {entry.item, entry.item_uid, entry.location},
                                origin ? std::optional{Origin{entry.origin, *origin}} : std::nullopt,
                            }
                        );
                        if constexpr (std::is_same_v<Type, SpawnRecord>) {
                            add_cue(Sound::item_spawned);
                        } else if (!was_moved(entry.item)) {
                            add_cue(Sound::item_placed);
                        }
                    } else if constexpr (std::is_same_v<Type, MoveRecord>) {
                        if (entry.location.space == space) {
                            add_cue(Sound::item_moved);
                        }
                    } else if constexpr (std::is_same_v<Type, SwapRecord>) {
                        if (entry.source_loc.space == space) {
                            add_cue(Sound::item_swapped);
                        }
                    } else if constexpr (std::is_same_v<Type, DisappearRecord>) {
                        if (entry.location.space == space) {
                            add_cue(Sound::item_disappeared, Audio::kBaseStrengthQuarters, 3);
                        }
                    } else if constexpr (std::is_same_v<Type, NavigationRecord>) {
                        add_cue(Sound::space_changed, Audio::kBaseStrengthQuarters, 1);
                    }
                },
                record
            );
        }

        /* Rank only when over budget, then emit in order of first occurrence. */
        std::array<std::size_t, 11> order{};
        for (std::size_t index = 0; index < cue_count; ++index) {
            order[index] = index;
        }
        std::size_t emit_count = cue_count;
        if (emit_count > 6) {
            std::stable_sort(
                order.begin(),
                order.begin() + static_cast<std::ptrdiff_t>(cue_count),
                [&](std::size_t left, std::size_t right) {
                    return cues[left].priority > cues[right].priority;
                }
            );
            emit_count = 6;
            std::sort(order.begin(), order.begin() + 6);
        }
        for (std::size_t index = 0; index < emit_count; ++index) {
            const auto &cue = cues[order[index]];
            append(space, Audio{cue.sound, cue.strength_quarters});
        }
    }

} // namespace serakki::presentation
