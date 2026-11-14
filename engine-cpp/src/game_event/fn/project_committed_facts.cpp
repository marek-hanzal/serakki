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
using TextSet = std::pmr::unordered_set<std::string_view>;
struct PlacementKey {
    std::string_view id, space;
    Symbol uid;
    Position position;
    friend bool operator==(const PlacementKey &, const PlacementKey &) = default;
};
struct PlacementHash {
    std::size_t operator()(const PlacementKey &key) const noexcept {
        auto hash = std::hash<std::string_view>{}(key.id);
        const auto combine = [&hash](std::size_t value) {
            hash ^= value + static_cast<std::size_t>(0x9e3779b9U) + (hash << 6U) + (hash >> 2U);
        };
        combine(std::hash<std::string_view>{}(key.space));
        combine(key.uid.index);
        combine(static_cast<std::size_t>(key.position.x));
        combine(static_cast<std::size_t>(key.position.y));
        return hash;
    }
};
std::string_view participant(const EngineFact &fact) {
    return std::visit(
        [](const auto &value) -> std::string_view {
            using Fact = std::decay_t<decltype(value)>;
            if constexpr (std::is_same_v<Fact, LifecycleSettled>) {
                return value.item_id.text();
            } else if constexpr (std::is_same_v<Fact, GameEvent>) {
                return std::visit(
                    [](const auto &event) -> std::string_view {
                        using Event = std::decay_t<decltype(event)>;
                        if constexpr (std::is_same_v<Event, CounterChanged>) {
                            return event.item_id.text();
                        } else if constexpr (std::is_same_v<Event, ItemRemoved>) {
                            return event.snapshot->item.id.text();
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
    TextSet requested(memory.get()), previous(memory.get()), final(memory.get()),
        captured(memory.get());
    TextSet live_jobs(memory.get()), settled_jobs(memory.get());
    for (const auto &fact : facts) {
        const auto id = participant(fact);
        // An explicit empty identity is a valid replay value, so presence cannot
        // be inferred from string length. Only default string_view is the sentinel.
        if (id.data() != nullptr) {
            requested.insert(id);
        }
        if (const auto *event = std::get_if<GameEvent>(&fact)) {
            if (const auto *completed = std::get_if<JobCompleted>(event)) {
                settled_jobs.insert(completed->job.job_id.text());
            } else if (const auto *aborted = std::get_if<JobAborted>(event)) {
                settled_jobs.insert(aborted->job.job_id.text());
            }
        }
    }
    std::uint64_t work = 0;
    for (std::size_t ordinal = 0;
         ordinal < before.item_count() && previous.size() < requested.size(); ++ordinal) {
        const auto id = before.item(ordinal).id.text();
        if (requested.contains(id)) {
            previous.insert(id);
        }
        ++work;
    }
    for (std::size_t ordinal = 0; ordinal < after.jobs.size(); ++ordinal) {
        live_jobs.insert(after.jobs.at(ordinal).id.text());
    }
    bool final_ready = false;
    const auto final_member = [&](const IdentityText &id) {
        if (!final_ready) {
            final.reserve(after.item_count());
            for (std::size_t ordinal = 0; ordinal < after.item_count(); ++ordinal) {
                final.insert(after.item(ordinal).id.text());
                ++work;
            }
            final_ready = true;
        }
        return final.contains(id.text());
    };
    std::pmr::unordered_set<PlacementKey, PlacementHash> placements(memory.get());
    bool placements_ready = false;
    const auto final_placement = [&](const auto &event) {
        if (!placements_ready) {
            placements.reserve(after.item_count());
            for (std::size_t ordinal = 0; ordinal < after.item_count(); ++ordinal) {
                const auto &item = after.item(ordinal);
                placements.insert(
                    {item.id.text(), item.space.text(), item.item_uid, item.position()});
                ++work;
            }
            placements_ready = true;
        }
        return placements.contains({event.item_id.text(), event.location.space.text(),
                                    event.item_uid, event.location.position});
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
            if (previous.contains(lifecycle->item_id.text()) && lifecycle->visible &&
                !final_member(lifecycle->item_id) &&
                (!lifecycle->successor_id.present() || !final_member(lifecycle->successor_id))) {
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
                    return live_jobs.contains(value.job.job_id.text()) ||
                           settled_jobs.contains(value.job.job_id.text());
                } else if constexpr (std::is_same_v<Event, CounterChanged>) {
                    return previous.contains(value.item_id.text()) || final_member(value.item_id);
                } else if constexpr (std::is_same_v<Event, ItemRemoved>) {
                    const auto &id = value.snapshot->item.id;
                    return previous.contains(id.text()) && !final_member(id) &&
                           captured.insert(id.text()).second;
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
