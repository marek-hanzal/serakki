#include "game_event/fn/project_committed_facts.hpp"

#include "engine_profile/service/engine_profile.hpp"
#include "game_persistence/service/write_state.hpp"

#include <functional>
#include <memory_resource>
#include <optional>
#include <string_view>
#include <unordered_set>

namespace serakki {
namespace {
using IdentitySet = std::pmr::unordered_set<RuntimeId>;
struct PlacementKey {
    RuntimeId id, space;
    Symbol uid;
    Position position;
    friend bool operator==(const PlacementKey &, const PlacementKey &) = default;
};
struct PlacementHash {
    std::size_t operator()(const PlacementKey &key) const noexcept {
        auto hash = std::hash<RuntimeId>{}(key.id);
        const auto combine = [&hash](std::size_t value) {
            hash ^= value + static_cast<std::size_t>(0x9e3779b9U) + (hash << 6U) + (hash >> 2U);
        };
        combine(std::hash<RuntimeId>{}(key.space));
        combine(key.uid.value);
        combine(static_cast<std::size_t>(key.position.x));
        combine(static_cast<std::size_t>(key.position.y));
        return hash;
    }
};
RuntimeId participant(const EngineFact &fact) {
    return std::visit(
        [](const auto &value) -> RuntimeId {
            using Fact = std::decay_t<decltype(value)>;
            if constexpr (std::is_same_v<Fact, LifecycleSettled>) {
                return value.item_id;
            } else if constexpr (std::is_same_v<Fact, GameEvent>) {
                return std::visit(
                    [](const auto &event) -> RuntimeId {
                        using Event = std::decay_t<decltype(event)>;
                        if constexpr (std::is_same_v<Event, CounterChanged>) {
                            return event.item_id;
                        } else if constexpr (std::is_same_v<Event, ItemRemoved>) {
                            return event.snapshot->item.id;
                        } else {
                            return {};
                        }
                    },
                    value);
            } else {
                return {};
            }
        },
        fact);
}
} // namespace

PagedArray<GameEvent> project_committed_facts(const RuntimeState &before, const RuntimeState &after,
                                              std::span<const EngineFact> facts,
                                              const std::shared_ptr<RuntimeMemory> &memory,
                                              EngineProfile *profile) {
    ProfileScope scope(profile, ProfileOperation::event_projection, 0);
    PagedArray<GameEvent> events(memory);
    if (facts.empty() && before.current_space == after.current_space) {
        return events;
    }
    const bool indexed_before = before.item_lookup_prepared();
    const bool indexed_after = after.item_lookup_prepared();
    IdentitySet requested(memory.get()), previous(memory.get()), final(memory.get()),
        captured(memory.get());
    std::uint64_t work = 0;
    if (!indexed_before) {
        for (const auto &fact : facts) {
            const auto id = participant(fact);
            if (id != 0) {
                requested.insert(id);
            }
        }
        for (std::size_t ordinal = 0;
             ordinal < before.item_count() && previous.size() < requested.size(); ++ordinal) {
            const auto id = before.item(ordinal).id;
            if (requested.contains(id)) {
                previous.insert(id);
            }
            ++work;
        }
    }
    const auto previous_member = [&](RuntimeId id) {
        return indexed_before ? before.find_item(id).has_value() : previous.contains(id);
    };
    IdentitySet live_jobs(memory.get()), settled_jobs(memory.get());
    bool jobs_ready = false;
    const auto retained_job = [&](RuntimeId id) {
        if (!jobs_ready) {
            // A grouped replay may settle a start before the first reverse-visited start.
            // Membership therefore belongs to the whole receipt, not its visited prefix.
            for (const auto &fact : facts) {
                if (const auto *event = std::get_if<GameEvent>(&fact)) {
                    if (const auto *completed = std::get_if<JobCompleted>(event)) {
                        settled_jobs.insert(completed->job.job_id);
                    } else if (const auto *aborted = std::get_if<JobAborted>(event)) {
                        settled_jobs.insert(aborted->job.job_id);
                    }
                }
            }
            for (std::size_t ordinal = 0; ordinal < after.jobs.size(); ++ordinal) {
                live_jobs.insert(after.jobs.at(ordinal).id);
            }
            jobs_ready = true;
        }
        return live_jobs.contains(id) || settled_jobs.contains(id);
    };
    bool final_ready = false;
    const auto final_member = [&](RuntimeId id) {
        if (indexed_after) {
            return after.find_item(id).has_value();
        }
        if (!final_ready) {
            final.reserve(after.item_count());
            for (std::size_t ordinal = 0; ordinal < after.item_count(); ++ordinal) {
                final.insert(after.item(ordinal).id);
                ++work;
            }
            final_ready = true;
        }
        return final.contains(id);
    };
    std::pmr::unordered_set<PlacementKey, PlacementHash> placements(memory.get());
    bool placements_ready = false;
    const auto final_placement = [&](const auto &event) {
        if (!placements_ready) {
            placements.reserve(after.item_count());
            for (std::size_t ordinal = 0; ordinal < after.item_count(); ++ordinal) {
                const auto &item = after.item(ordinal);
                placements.insert({item.id, item.space, item.item_uid, item.position()});
                ++work;
            }
            placements_ready = true;
        }
        return placements.contains(
            {event.item_id, event.location.space, event.item_uid, event.location.position});
    };
    Symbol destroyed;
    if (before.current_space != after.current_space &&
        !after.space_definition(before.current_space).present()) {
        for (const auto &fact : facts) {
            const auto *event = std::get_if<GameEvent>(&fact);
            const auto *navigation =
                event == nullptr ? nullptr : std::get_if<CurrentSpaceChanged>(event);
            if (navigation != nullptr && navigation->previous_space == before.current_space) {
                destroyed = navigation->destroyed_space_uid;
                if (destroyed.present()) {
                    break;
                }
            }
        }
    }
    for (auto cursor = facts.rbegin(); cursor != facts.rend(); ++cursor) {
        if (const auto *lifecycle = std::get_if<LifecycleSettled>(&*cursor)) {
            if (previous_member(lifecycle->item_id) && lifecycle->visible &&
                !final_member(lifecycle->item_id) &&
                (!(lifecycle->successor_id != 0) || !final_member(lifecycle->successor_id))) {
                events.push_back(ItemDisappeared{lifecycle->location.space, lifecycle->item_id,
                                                 lifecycle->item_uid, lifecycle->location});
            }
            continue;
        }
        const GameEvent event = std::holds_alternative<JobAdmitted>(*cursor)
                                    ? GameEvent{JobStarted{std::get<JobAdmitted>(*cursor).job}}
                                    : std::get<GameEvent>(*cursor);
        const bool keep = std::visit(
            [&](const auto &value) {
                using Event = std::decay_t<decltype(value)>;
                if constexpr (std::is_same_v<Event, JobStarted>) {
                    return retained_job(value.job.job_id);
                } else if constexpr (std::is_same_v<Event, CounterChanged>) {
                    return previous_member(value.item_id) || final_member(value.item_id);
                } else if constexpr (std::is_same_v<Event, ItemRemoved>) {
                    const auto &id = value.snapshot->item.id;
                    return previous_member(id) && !final_member(id) && captured.insert(id).second;
                } else if constexpr (std::is_same_v<Event, ItemSpawned> ||
                                     std::is_same_v<Event, ItemPlaced>) {
                    return final_placement(value);
                } else if constexpr (std::is_same_v<Event, CurrentSpaceChanged>) {
                    return false;
                } else {
                    return true;
                }
            },
            event);
        if (keep) {
            events.push_back(event);
        }
    }
    for (std::size_t first = 0; first < events.size() / 2; ++first) {
        const auto last = events.size() - 1 - first;
        auto value = events.at(first);
        events.set(first, events.at(last));
        events.set(last, std::move(value));
    }
    if (before.current_space != after.current_space) {
        events.push_back(CurrentSpaceChanged{before.current_space, after.current_space, destroyed});
    }
    scope.work_units(work);
    return events;
}
} // namespace serakki
