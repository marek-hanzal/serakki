#include "game_runtime/service/assert_valid.hpp"
#include "game_config/schema/game_config.hpp"
#include "game_config/service/read_prepared.hpp"
#include "game_persistence/schema/decoded_state.hpp"
#include "game_runtime/error/engine_error.hpp"
#include "game_runtime/schema/runtime_check_result.hpp"
#include <algorithm>
#include <cmath>
#include <map>
#include <stdexcept>

namespace serakki {
namespace {
struct NativeRead {
    const RuntimeState &state;
    auto item_count() const { return state.item_count(); }
    const auto &item(std::size_t i) const { return state.item(i); }
    auto position(std::size_t i) const { return item(i).position(); }
    bool has_counters(std::size_t i) const { return item(i).has_counters(); }
    auto counter_count(std::size_t i) const { return has_counters(i) ? item(i).counters.count : 0; }
    const auto &counter(std::size_t i, std::size_t j) const {
        return state.counters.at(item(i).counters.begin + j);
    }
    bool has_schedule(std::size_t i) const { return item(i).has_schedule(); }
    auto schedule_count(std::size_t i) const {
        return has_schedule(i) ? item(i).schedule.count : 0;
    }
    const auto &schedule(std::size_t i, std::size_t j) const {
        return state.schedules.at(item(i).schedule.begin + j);
    }
    auto space_count() const { return state.spaces.size(); }
    const auto &space(std::size_t i) const { return state.spaces.at(i); }
    auto job_count() const { return state.jobs.size(); }
    const auto &job(std::size_t i) const { return state.jobs.at(i); }
    auto atmosphere_count() const { return state.atmospheres.size(); }
    const auto &atmosphere(std::size_t i) const { return state.atmospheres.at(i); }
};
struct DecodedRead {
    const DecodedState &state;
    auto item_count() const { return state.items.size(); }
    const auto &item(std::size_t i) const { return state.items.at(i).value; }
    auto position(std::size_t i) const { return state.items.at(i).position; }
    bool has_counters(std::size_t i) const { return state.items.at(i).counters.has_value(); }
    auto counter_count(std::size_t i) const {
        const auto &v = state.items.at(i).counters;
        return v ? v->size() : 0;
    }
    const auto &counter(std::size_t i, std::size_t j) const {
        const auto &values = state.items.at(i).counters;
        if (!values)
            throw std::logic_error("Counter access requires admitted receipts.");
        return values->at(j);
    }
    bool has_schedule(std::size_t i) const { return state.items.at(i).schedule.has_value(); }
    auto schedule_count(std::size_t i) const {
        const auto &v = state.items.at(i).schedule;
        return v ? v->size() : 0;
    }
    const auto &schedule(std::size_t i, std::size_t j) const {
        const auto &values = state.items.at(i).schedule;
        if (!values)
            throw std::logic_error("Schedule access requires admitted receipts.");
        return values->at(j);
    }
    auto space_count() const { return state.spaces.size(); }
    const auto &space(std::size_t i) const { return state.spaces.at(i); }
    auto job_count() const { return state.jobs.size(); }
    const auto &job(std::size_t i) const { return state.jobs.at(i); }
    auto atmosphere_count() const { return state.atmospheres ? state.atmospheres->size() : 0; }
    const auto &atmosphere(std::size_t i) const {
        const auto &values = state.atmospheres;
        if (!values)
            throw std::logic_error("Atmosphere access requires admitted receipts.");
        return values->at(i);
    }
};
[[noreturn]] void invalid(const char *message) {
    throw EngineError(ErrorCode::invalid_runtime, message);
}
// Capacities are powers of two; every probe is bounded even on malformed input.
// Scalar mixing avoids dense allocation by sparse safe53 identity values.
std::size_t key_hash(std::uint64_t value) noexcept {
    value ^= value >> 30U;
    value *= UINT64_C(0xbf58476d1ce4e5b9);
    value ^= value >> 27U;
    value *= UINT64_C(0x94d049bb133111eb);
    return static_cast<std::size_t>(value ^ (value >> 31U));
}
std::size_t cell_hash(std::uint64_t space, std::uint64_t x, std::uint64_t y) noexcept {
    auto hash = key_hash(space);
    hash ^= key_hash(x) + 0x9e3779b9U + (hash << 6U) + (hash >> 2U);
    hash ^= key_hash(y) + 0x9e3779b9U + (hash << 6U) + (hash >> 2U);
    return hash;
}
std::shared_ptr<RuntimeMemory> validation_memory(std::shared_ptr<RuntimeMemory> memory) {
    if (!memory)
        throw std::invalid_argument("Validation scratch requires its RuntimeMemory owner.");
    return memory;
}
std::size_t next_capacity(std::size_t current, std::size_t maximum) {
    const auto next = current ? current : std::size_t{8};
    if (current && current > maximum / 2)
        throw std::length_error("Runtime validation scratch capacity exhausted.");
    const auto result = current ? current * 2 : next;
    if (result > maximum)
        throw std::length_error("Runtime validation scratch capacity exhausted.");
    return result;
}
template <typename Read>
void assert_model(const Read &read, const GameConfig &config, RuntimeValidationScratch &scratch) {
    using Role = RuntimeValidationScratch::Role;
    scratch.reset();
    RuntimeCheckResult result;
    const auto admit_id = [&](RuntimeId id, std::size_t ordinal, Role role) {
        if (!id || id > max_runtime_id || !scratch.insert_role(id, ordinal, role))
            invalid("Live runtime identities must be unique positive safe integers.");
    };
    for (std::size_t i = 0; i < read.item_count(); ++i) {
        const auto &item = read.item(i);
        if (!config.item(item.item_uid))
            throw EngineError::domain(DomainTag::item_not_found, {{"itemUid", item.item_uid.value}},
                                      "Runtime Item definition is missing.");
        admit_id(item.id, i, Role::item);
        admit_id(item.revision, i, Role::revision);
        if (item.hold_id)
            admit_id(item.hold_id, i, Role::hold);
    }
    bool has_home = false;
    for (std::size_t i = 0; i < read.space_count(); ++i) {
        const auto &row = read.space(i);
        if (!row.owner_id && row.creating_def == config.start().current_space_uid)
            has_home = true;
        admit_id(row.id, i, Role::space);
        if (!config.space(row.creating_def) || !config.space(row.active_def))
            invalid("Runtime Space definition is missing.");
        for (std::size_t j = 0; j < i; ++j)
            if (read.space(j).owner_id == row.owner_id &&
                read.space(j).creating_def == row.creating_def)
                invalid("Runtime Space addresses must be unique.");
    }
    for (std::size_t i = 0; i < read.job_count(); ++i)
        admit_id(read.job(i).id, i, Role::job);
    if (read.state.current_space && !has_home)
        invalid("Started world requires its canonical global home Space.");
    // Zero current Space is only the exact empty, unstarted world.
    if (!read.state.current_space) {
        if (read.space_count() || read.item_count() || read.job_count() ||
            read.state.previous_space)
            invalid("Only an empty unstarted world can omit current Space.");
    } else if (!scratch.find_role(read.state.current_space, Role::space))
        invalid("Current Space is not initialized.");
    if (read.state.previous_space && !scratch.find_role(read.state.previous_space, Role::space))
        invalid("Previous Space is not initialized.");
    for (std::size_t i = 0; i < read.space_count(); ++i) {
        const auto &row = read.space(i);
        if (!row.owner_id)
            continue;
        if (!scratch.find_role(row.owner_id, Role::item))
            invalid("Inventory Space owner is missing.");
        auto owner = row.owner_id;
        std::size_t depth = 0;
        while (owner) {
            if (++depth > read.space_count())
                invalid("Inventory ownership contains a cycle.");
            const auto owner_item = scratch.find_role(owner, Role::item);
            if (!owner_item)
                invalid("Inventory Space owner is missing.");
            const auto parent = scratch.find_role(read.item(*owner_item).space, Role::space);
            if (!parent)
                invalid("Item Space is not initialized.");
            const auto &parent_row = read.space(*parent);
            if (parent_row.id == row.id)
                invalid("Inventory ownership contains a cycle.");
            owner = parent_row.owner_id;
        }
    }
    for (std::size_t i = 0; i < read.item_count(); ++i) {
        const auto &item = read.item(i);
        const auto *definition = config.item(item.item_uid);
        for (std::size_t j = 0; j < read.counter_count(i); ++j) {
            const auto &receipt = read.counter(i, j);
            if (!config.has_counter(receipt.uid) || !receipt.state.is_valid())
                result.issues.emplace_back(CounterStateIssue{
                    item.id, receipt.uid.value,
                    config.has_counter(receipt.uid) ? CounterStateIssueReason::invalid
                                                    : CounterStateIssueReason::unexpected});
            for (std::size_t k = 0; k < j; ++k)
                if (read.counter(i, k).uid == receipt.uid)
                    invalid("Counter receipt UID is duplicated.");
        }
        if (!definition)
            throw std::logic_error("Validated Item definition disappeared.");
        const auto &timers = read_prepared(definition->intervals, config);
        bool invalid_phase = read.has_schedule(i) && read.schedule_count(i) != timers.size();
        for (const auto &timer : timers) {
            const auto uid = read_prepared(timer.uid, config);
            const auto period = read_prepared(timer.interval_ms, config);
            if (period < 100 || period > max_runtime_id)
                invalid("Interval period is outside its domain.");
            if (!read.has_schedule(i))
                continue;
            bool found = false;
            for (std::size_t j = 0; j < read.schedule_count(i); ++j)
                if (read.schedule(i, j).uid == uid) {
                    if (found)
                        invalid_phase = true;
                    found = true;
                    const auto remaining = read.schedule(i, j).remaining_ms;
                    if (!remaining || remaining > period)
                        invalid_phase = true;
                }
            if (!found)
                invalid_phase = true;
        }
        if (timers.empty() && read.has_schedule(i))
            result.issues.emplace_back(
                ItemScheduleIssue{item.id, ScheduleIssueReason::unexpected_state});
        else if (!timers.empty() && !read.has_schedule(i))
            result.issues.emplace_back(
                ItemScheduleIssue{item.id, ScheduleIssueReason::missing_state});
        else if (invalid_phase)
            result.issues.emplace_back(
                ItemScheduleIssue{item.id, ScheduleIssueReason::invalid_phase});
    }
    for (std::size_t i = 0; i < read.atmosphere_count(); ++i) {
        const auto &value = read.atmosphere(i);
        if (!scratch.find_role(value.space, Role::space) ||
            !config.atmosphere(value.atmosphere_uid) ||
            (value.from_atmosphere_uid.present() &&
             (!config.atmosphere(value.from_atmosphere_uid) || !std::isfinite(value.duration) ||
              value.duration <= 0 || value.duration > 1440 || !std::isfinite(value.elapsed) ||
              value.elapsed < 0 || value.elapsed >= value.duration)))
            result.issues.emplace_back(AtmosphereStateIssue{value.space});
        for (std::size_t j = 0; j < i; ++j)
            if (read.atmosphere(j).space == value.space)
                invalid("Atmosphere Space is duplicated.");
    }
    if (read.state.current_playlist_uid.present() &&
        !config.has_playlist(read.state.current_playlist_uid))
        result.issues.emplace_back(
            CurrentPlaylistMissingIssue{read.state.current_playlist_uid.value});
    for (std::size_t i = 0; i < read.job_count(); ++i) {
        const auto &job = read.job(i);
        const auto owner = scratch.find_role(job.owner_item_id, Role::item);
        if (!owner)
            result.issues.emplace_back(JobOwnerMissingIssue{job.id, job.owner_item_id});
        else {
            const auto *definition = config.item(read.item(*owner).item_uid);
            if (!definition || !definition->production ||
                !definition->production->line(job.production_uid))
                result.issues.emplace_back(
                    JobLineMissingIssue{job.id, job.owner_item_id, job.production_uid.value});
        }
        if (!scratch.insert_job_owner(job.owner_item_id, i))
            invalid("Job owner has multiple active Jobs.");
        if (job.duration_ms > max_runtime_id || job.remaining_ms > job.duration_ms)
            result.issues.emplace_back(JobTimeInvalidIssue{
                job.id, job.duration_ms, job.remaining_ms,
                job.duration_ms > max_runtime_id ? JobTimeIssueReason::invalid_duration
                                                 : JobTimeIssueReason::remaining_exceeds_duration});
    }
    std::map<std::size_t, std::vector<RuntimeId>> conflicts;
    for (std::size_t i = 0; i < read.item_count(); ++i) {
        const auto &item = read.item(i);
        const auto position = read.position(i);
        const auto first = scratch.insert_cell(item.space, position.x, position.y, i);
        if (first != i) {
            auto &ids = conflicts[first];
            if (ids.empty())
                ids.push_back(read.item(first).id);
            ids.push_back(item.id);
        }
        const auto row = scratch.find_role(item.space, Role::space);
        if (!row)
            invalid("Item Space is not initialized.");
        const auto *geometry = config.space(read.space(*row).active_def);
        if (!geometry || !geometry->geometry().is_cell(position))
            result.issues.emplace_back(LocationUnavailableIssue{item.id, {item.space, position}});
    }
    for (auto &[index, ids] : conflicts)
        result.issues.emplace_back(
            LocationOccupiedIssue{std::move(ids), {read.item(index).space, read.position(index)}});
    if (!result.issues.empty())
        throw EngineError::domain(DomainTag::runtime_invalid,
                                  {{"result", write_runtime_check_result(result)}},
                                  "The Game runtime is invalid.");
}
std::string_view reason_name(CounterStateIssueReason reason) {
    switch (reason) {
    case CounterStateIssueReason::invalid:
        return "invalid";
    case CounterStateIssueReason::unexpected:
        return "unexpected";
    }
    std::unreachable();
}
std::string_view reason_name(InventoryIssueReason reason) {
    switch (reason) {
    case InventoryIssueReason::duplicate_owner:
        return "duplicate-owner";
    case InventoryIssueReason::invalid_instance:
        return "invalid-instance";
    case InventoryIssueReason::missing_space:
        return "missing-space";
    case InventoryIssueReason::missing_owner:
        return "missing-owner";
    case InventoryIssueReason::uninitialized_instance:
        return "uninitialized-instance";
    case InventoryIssueReason::self_contained:
        return "self-contained";
    }
    std::unreachable();
}
std::string_view reason_name(ScheduleIssueReason reason) {
    switch (reason) {
    case ScheduleIssueReason::unexpected_state:
        return "unexpected-state";
    case ScheduleIssueReason::missing_state:
        return "missing-state";
    case ScheduleIssueReason::invalid_phase:
        return "invalid-phase";
    }
    std::unreachable();
}
std::string_view reason_name(JobTimeIssueReason reason) {
    switch (reason) {
    case JobTimeIssueReason::invalid_duration:
        return "invalid-duration";
    case JobTimeIssueReason::invalid_remaining:
        return "invalid-remaining";
    case JobTimeIssueReason::remaining_exceeds_duration:
        return "remaining-exceeds-duration";
    }
    std::unreachable();
}
nlohmann::ordered_json write_location(const RuntimeIssueLocation &location) {
    return {{"space", location.space},
            {"position", {{"x", location.position.x}, {"y", location.position.y}}}};
}
template <typename Issue> nlohmann::ordered_json write_issue(const Issue &issue) {
    if constexpr (std::is_same_v<Issue, CounterStateIssue>)
        return {{"type", "item:counter"},
                {"itemId", issue.item_id},
                {"counterUid", issue.counter_uid},
                {"reason", reason_name(issue.reason)}};
    else if constexpr (std::is_same_v<Issue, AtmosphereStateIssue>)
        return {{"type", "atmosphere:state"}, {"space", issue.space}};
    else if constexpr (std::is_same_v<Issue, CurrentPlaylistMissingIssue>)
        return {{"type", "music:playlist-missing"}, {"playlistUid", issue.playlist_uid}};
    else if constexpr (std::is_same_v<Issue, InventoryIssue>) {
        auto path = nlohmann::ordered_json::array();
        for (const auto &part : issue.path)
            std::visit([&](const auto &value) { path.push_back(value); }, part);
        nlohmann::ordered_json result{{"type", "space:inventory"},
                                      {"space", issue.space},
                                      {"path", std::move(path)},
                                      {"reason", reason_name(issue.reason)}};
        if (issue.item_id)
            result["itemId"] = *issue.item_id;
        return result;
    } else if constexpr (std::is_same_v<Issue, DuplicateItemIdIssue>)
        return {{"type", "item:id:duplicate"}, {"itemId", issue.item_id}};
    else if constexpr (std::is_same_v<Issue, ItemScheduleIssue>)
        return {{"type", "item:schedule"},
                {"itemId", issue.item_id},
                {"reason", reason_name(issue.reason)}};
    else if constexpr (std::is_same_v<Issue, DuplicateJobIdIssue>)
        return {{"type", "job:id:duplicate"}, {"jobId", issue.job_id}};
    else if constexpr (std::is_same_v<Issue, JobOwnerMissingIssue>)
        return {{"type", "job:owner-missing"},
                {"jobId", issue.job_id},
                {"ownerItemId", issue.owner_item_id}};
    else if constexpr (std::is_same_v<Issue, JobOwnerMultipleActiveIssue>)
        return {{"type", "job:owner:multiple-active"},
                {"ownerItemId", issue.owner_item_id},
                {"jobIds", issue.job_ids}};
    else if constexpr (std::is_same_v<Issue, JobLineMissingIssue>)
        return {{"type", "job:line-missing"},
                {"jobId", issue.job_id},
                {"ownerItemId", issue.owner_item_id},
                {"productionUid", issue.production_uid}};
    else if constexpr (std::is_same_v<Issue, JobTimeInvalidIssue>)
        return {{"type", "job:time-invalid"},
                {"jobId", issue.job_id},
                {"durationMs", issue.duration_ms},
                {"remainingMs", issue.remaining_ms},
                {"reason", reason_name(issue.reason)}};
    else if constexpr (std::is_same_v<Issue, LocationOccupiedIssue>)
        return {{"type", "location:occupied"},
                {"itemIds", issue.item_ids},
                {"location", write_location(issue.location)}};
    else if constexpr (std::is_same_v<Issue, LocationUnavailableIssue>)
        return {{"type", "location:unavailable"},
                {"itemId", issue.item_id},
                {"location", write_location(issue.location)}};
    else
        static_assert(sizeof(Issue) == 0, "Every Runtime issue has an exact wire projection");
}

} // namespace
RuntimeValidationScratch::RuntimeValidationScratch(std::shared_ptr<RuntimeMemory> memory)
    : memory_(validation_memory(std::move(memory))), roles_(memory_.get()),
      job_owners_(memory_.get()), cells_(memory_.get()) {}

void RuntimeValidationScratch::reset() noexcept {
    std::ranges::fill(roles_, RoleBucket{});
    std::ranges::fill(job_owners_, OwnerBucket{});
    std::ranges::fill(cells_, CellBucket{});
    role_count_ = owner_count_ = cell_count_ = 0;
}
std::size_t RuntimeValidationScratch::capacity_bytes() const noexcept {
    return roles_.capacity() * sizeof(RoleBucket) + job_owners_.capacity() * sizeof(OwnerBucket) +
           cells_.capacity() * sizeof(CellBucket);
}
void RuntimeValidationScratch::grow_roles() {
    std::pmr::vector<RoleBucket> next(memory_.get());
    next.resize(next_capacity(roles_.size(), next.max_size()));
    for (const auto &entry : roles_) {
        if (!entry.id)
            continue;
        auto slot = key_hash(entry.id) & (next.size() - 1);
        auto remaining = next.size();
        while (next[slot].id && remaining) {
            --remaining;
            slot = (slot + 1) & (next.size() - 1);
        }
        if (!remaining)
            throw std::logic_error("Validation scratch rehash has no empty bucket.");
        next[slot] = entry;
    }
    roles_.swap(next);
}
void RuntimeValidationScratch::grow_job_owners() {
    std::pmr::vector<OwnerBucket> next(memory_.get());
    next.resize(next_capacity(job_owners_.size(), next.max_size()));
    for (const auto &entry : job_owners_) {
        if (entry.ordinal == empty)
            continue;
        auto slot = key_hash(entry.owner) & (next.size() - 1);
        auto remaining = next.size();
        while (next[slot].ordinal != empty && remaining) {
            --remaining;
            slot = (slot + 1) & (next.size() - 1);
        }
        if (!remaining)
            throw std::logic_error("Validation scratch rehash has no empty bucket.");
        next[slot] = entry;
    }
    job_owners_.swap(next);
}
void RuntimeValidationScratch::grow_cells() {
    std::pmr::vector<CellBucket> next(memory_.get());
    next.resize(next_capacity(cells_.size(), next.max_size()));
    for (const auto &entry : cells_) {
        if (entry.ordinal == empty)
            continue;
        auto slot = cell_hash(entry.space, entry.x, entry.y) & (next.size() - 1);
        auto remaining = next.size();
        while (next[slot].ordinal != empty && remaining) {
            --remaining;
            slot = (slot + 1) & (next.size() - 1);
        }
        if (!remaining)
            throw std::logic_error("Validation scratch rehash has no empty bucket.");
        next[slot] = entry;
    }
    cells_.swap(next);
}
bool RuntimeValidationScratch::insert_role(std::uint64_t id, std::size_t ordinal, Role role) {
    if (!id)
        throw std::logic_error("Validation identity insertion requires a nonzero key.");
    const auto hash = key_hash(id);
    std::size_t slot = 0;
    if (!roles_.empty()) {
        slot = hash & (roles_.size() - 1);
        for (std::size_t remaining = roles_.size(); remaining; --remaining) {
            if (!roles_[slot].id)
                break;
            if (roles_[slot].id == id)
                return false;
            slot = (slot + 1) & (roles_.size() - 1);
        }
    }
    // Duplicate detection precedes growth. Reuse its empty slot unless rehashed.
    if (role_count_ == roles_.size() - roles_.size() / 4) {
        grow_roles();
        slot = hash & (roles_.size() - 1);
        for (std::size_t remaining = roles_.size(); remaining; --remaining) {
            if (!roles_[slot].id)
                break;
            slot = (slot + 1) & (roles_.size() - 1);
        }
    }
    if (roles_[slot].id)
        throw std::logic_error("Validation identity table has no empty bucket.");
    roles_[slot] = {id, ordinal, role};
    ++role_count_;
    return true;
}
std::optional<std::size_t> RuntimeValidationScratch::find_role(std::uint64_t id,
                                                               Role role) const noexcept {
    if (!id || roles_.empty())
        return std::nullopt;
    auto slot = key_hash(id) & (roles_.size() - 1);
    for (std::size_t remaining = roles_.size(); remaining; --remaining) {
        const auto &entry = roles_[slot];
        if (!entry.id)
            return std::nullopt;
        if (entry.id == id)
            return entry.role == role ? std::optional{entry.ordinal} : std::nullopt;
        slot = (slot + 1) & (roles_.size() - 1);
    }
    return std::nullopt;
}
bool RuntimeValidationScratch::insert_job_owner(std::uint64_t owner, std::size_t ordinal) {
    const auto hash = key_hash(owner);
    std::size_t slot = 0;
    if (!job_owners_.empty()) {
        slot = hash & (job_owners_.size() - 1);
        for (std::size_t remaining = job_owners_.size(); remaining; --remaining) {
            if (job_owners_[slot].ordinal == empty)
                break;
            if (job_owners_[slot].owner == owner)
                return false;
            slot = (slot + 1) & (job_owners_.size() - 1);
        }
    }
    // Duplicate detection precedes growth. Reuse its empty slot unless rehashed.
    if (owner_count_ == job_owners_.size() - job_owners_.size() / 4) {
        grow_job_owners();
        slot = hash & (job_owners_.size() - 1);
        for (std::size_t remaining = job_owners_.size(); remaining; --remaining) {
            if (job_owners_[slot].ordinal == empty)
                break;
            slot = (slot + 1) & (job_owners_.size() - 1);
        }
    }
    if (job_owners_[slot].ordinal != empty)
        throw std::logic_error("Validation Job owner table has no empty bucket.");
    job_owners_[slot] = {owner, ordinal};
    ++owner_count_;
    return true;
}
std::size_t RuntimeValidationScratch::insert_cell(std::uint64_t space, std::uint64_t x,
                                                  std::uint64_t y, std::size_t ordinal) {
    const auto hash = cell_hash(space, x, y);
    std::size_t slot = 0;
    if (!cells_.empty()) {
        slot = hash & (cells_.size() - 1);
        for (std::size_t remaining = cells_.size(); remaining; --remaining) {
            if (cells_[slot].ordinal == empty)
                break;
            if (cells_[slot].space == space && cells_[slot].x == x && cells_[slot].y == y)
                return cells_[slot].ordinal;
            slot = (slot + 1) & (cells_.size() - 1);
        }
    }
    // Duplicate detection precedes growth. Reuse its empty slot unless rehashed.
    if (cell_count_ == cells_.size() - cells_.size() / 4) {
        grow_cells();
        slot = hash & (cells_.size() - 1);
        for (std::size_t remaining = cells_.size(); remaining; --remaining) {
            if (cells_[slot].ordinal == empty)
                break;
            slot = (slot + 1) & (cells_.size() - 1);
        }
    }
    if (cells_[slot].ordinal != empty)
        throw std::logic_error("Validation cell table has no empty bucket.");
    cells_[slot] = {space, x, y, ordinal};
    ++cell_count_;
    return ordinal;
}
void assert_valid(const RuntimeState &state, const GameConfig &config) {
    RuntimeValidationScratch scratch(config.memory());
    assert_valid(state, config, scratch);
}
void assert_valid(const DecodedState &state, const GameConfig &config) {
    RuntimeValidationScratch scratch(config.memory());
    assert_valid(state, config, scratch);
}
void assert_valid(const RuntimeState &state, const GameConfig &config,
                  RuntimeValidationScratch &scratch) {
    if (&state.config() != &config)
        invalid("Runtime and Config ownership differs.");
    assert_model(NativeRead{state}, config, scratch);
}
void assert_valid(const DecodedState &state, const GameConfig &config,
                  RuntimeValidationScratch &scratch) {
    assert_model(DecodedRead{state}, config, scratch);
}
nlohmann::ordered_json write_runtime_check_result(const RuntimeCheckResult &result) {
    auto issues = nlohmann::ordered_json::array();
    for (const auto &issue : result.issues)
        issues.push_back(std::visit([](const auto &value) { return write_issue(value); }, issue));
    return {{"issues", std::move(issues)}};
}
} // namespace serakki
