#include "world_memory/service/page_store.hpp"

#include <algorithm>
#include <exception>
#include <new>

namespace serakki {
    namespace {
        std::pmr::memory_resource *checked_upstream(std::pmr::memory_resource *upstream) {
            if (!upstream)
                throw std::invalid_argument("PageStore requires an upstream memory resource");
            return upstream;
        }

        template <typename T, typename... Args>
        T *create_value(std::pmr::memory_resource &memory, Args &&...args) {
            auto *storage = memory.allocate(sizeof(T), alignof(T));
            try {
                return std::construct_at(static_cast<T *>(storage), std::forward<Args>(args)...);
            } catch (...) {
                memory.deallocate(storage, sizeof(T), alignof(T));
                throw;
            }
        }

        template <typename T>
        void destroy_value(std::pmr::memory_resource &memory, T *value) noexcept {
            std::destroy_at(value);
            memory.deallocate(value, sizeof(T), alignof(T));
        }
    } // namespace

    PageStore::PageStore(std::pmr::memory_resource *upstream)
        : pool_(checked_upstream(upstream)), resource_(&pool_), directories_(&resource_),
          pages_(&resource_), lanes_(&resource_), active_(&resource_) {
    }

    PageStore::~PageStore() {
        if (!active_.empty())
            std::terminate();
        for (auto *directory : directories_) {
            for (auto *page : directory->current) {
                if (page) {
                    --current_pages_;
                    release_page(page, *directory);
                }
            }
        }
        if (current_pages_ != 0 || live_pages_ != 0)
            std::terminate();
        for (auto *page : pages_)
            destroy_value(resource_, page);
        for (auto *lane : lanes_)
            destroy_value(resource_, lane);
        for (auto *directory : directories_)
            destroy_value(resource_, directory);
    }

    PageStore::Diagnostics PageStore::diagnostics() const noexcept {
        return {current_pages_,
                live_pages_,
                peak_live_pages_,
                page_clones_,
                resource_.requests(),
                active_.size(),
                lanes_.size(),
                pages_.size()};
    }

    void *PageStore::Resource::do_allocate(std::size_t bytes, std::size_t alignment) {
        ++requests_;
        return upstream_->allocate(bytes, alignment);
    }

    void PageStore::Resource::do_deallocate(void *memory, std::size_t bytes,
                                            std::size_t alignment) {
        upstream_->deallocate(memory, bytes, alignment);
    }

    bool PageStore::Resource::do_is_equal(const std::pmr::memory_resource &other) const noexcept {
        return this == &other;
    }

    PageStore::Directory *PageStore::create_directory(PageOps operations) {
        auto *directory = create_value<Directory>(resource_, &resource_, operations);
        try {
            directories_.push_back(directory);
        } catch (...) {
            destroy_value(resource_, directory);
            throw;
        }
        return directory;
    }

    PageKey PageStore::ensure_page(Directory &directory, std::size_t page_index) {
        if (page_index == std::numeric_limits<std::size_t>::max())
            throw std::length_error("Column physical capacity exhausted");
        if (page_index >= directory.current.size())
            directory.current.resize(page_index + 1, nullptr);
        if (page_index >= directory.keys.size())
            directory.keys.resize(page_index + 1, missing_key);
        if (directory.keys[page_index] != missing_key)
            return directory.keys[page_index];
        if (pages_.size() == missing_key)
            throw std::length_error("World page key capacity exhausted");
        const auto key = static_cast<PageKey>(pages_.size());
        // Prepare all retained capabilities before publishing this key. Failed
        // growth may retain empty capacity, but acquires no page ownership edge.
        for (auto *lane : lanes_)
            if (lane->saved.size() <= key)
                lane->saved.resize(pages_.size() + 1);
        auto *metadata = create_value<Metadata>(resource_, &directory, page_index);
        try {
            pages_.push_back(metadata);
        } catch (...) {
            destroy_value(resource_, metadata);
            throw;
        }
        directory.keys[page_index] = key;
        return key;
    }

    PageStore::Page *PageStore::prepare_page(PageKey key) {
        auto &metadata = *pages_[key];
        auto &directory = *metadata.directory;
        auto *current = directory.current[metadata.index];
        if (metadata.prepared_stamp != open_stamp_) {
            for (auto *lane : active_) {
                auto &saved = lane->saved[key];
                if (saved.generation == lane->generation)
                    continue;
                if (saved.generation != 0)
                    std::terminate();
                // The list registration is the final fallible step for this saved
                // edge. A later failed capture/clone still leaves all values intact.
                lane->touched.push_back(key);
                if (current)
                    ++current->references;
                saved = {lane->generation, current};
            }
            metadata.prepared_stamp = open_stamp_;
        }
        if (!current || current->references != 1) {
            auto *replacement = directory.ops.create(resource_, current);
            ++live_pages_;
            peak_live_pages_ = std::max(peak_live_pages_, live_pages_);
            if (current)
                ++page_clones_;
            else
                ++current_pages_;
            directory.current[metadata.index] = replacement;
            release_page(current, directory);
            current = replacement;
        }
        return current;
    }

    void PageStore::check_guard(GuardKey guard) const {
        if (!guard.lane || !guard.lane->active || guard.lane->generation != guard.generation)
            throw std::logic_error("Observation guard is no longer active");
    }

    const PageStore::Page *PageStore::observed_page(const Directory &directory,
                                                    std::size_t page_index, GuardKey guard) const {
        check_guard(guard);
        if (page_index < directory.keys.size()) {
            const auto key = directory.keys[page_index];
            if (key != missing_key) {
                const auto &saved = guard.lane->saved[key];
                if (saved.generation == guard.generation)
                    return saved.page;
            }
        }
        return page_index < directory.current.size() ? directory.current[page_index] : nullptr;
    }

    PageStore::GuardKey PageStore::open_guard(bool undo) {
        // Generation doubles as the open stamp. Closing only removes requirements;
        // it never increments this clock and therefore cannot fail during rollback.
        if (open_stamp_ == std::numeric_limits<std::uint64_t>::max())
            throw std::length_error("World guard generation exhausted");
        auto *lane = first_free_;
        if (lane) {
            first_free_ = lane->next_free;
        } else {
            lane = create_value<GuardLane>(resource_, &resource_);
            try {
                lane->saved.resize(pages_.size());
                lanes_.push_back(lane);
            } catch (...) {
                destroy_value(resource_, lane);
                throw;
            }
        }
        try {
            active_.push_back(lane);
        } catch (...) {
            lane->next_free = first_free_;
            first_free_ = lane;
            throw;
        }
        if (lane->active || !lane->touched.empty())
            std::terminate();
        lane->generation = ++open_stamp_;
        lane->next_free = nullptr;
        lane->undo = undo;
        lane->active = true;
        return {lane, lane->generation};
    }

    void PageStore::release_page(Page *page, const Directory &directory) noexcept {
        if (page && --page->references == 0) {
            directory.ops.destroy(resource_, page);
            --live_pages_;
        }
    }

    void PageStore::close_guard(GuardKey guard, bool restore) noexcept {
        if (active_.empty() || active_.back() != guard.lane)
            std::terminate();
        auto &lane = *guard.lane;
        if (!lane.active || lane.generation != guard.generation || (restore && !lane.undo))
            std::terminate();
        for (const auto key : lane.touched) {
            auto &metadata = *pages_[key];
            auto &saved = lane.saved[key];
            if (saved.generation != guard.generation)
                std::terminate();
            if (restore) {
                auto &current = metadata.directory->current[metadata.index];
                auto *previous = std::exchange(current, saved.page);
                saved.page = nullptr; // Transfer this guard's edge to the directory.
                if (!previous && current)
                    ++current_pages_;
                else if (previous && !current)
                    --current_pages_;
                release_page(previous, *metadata.directory);
            } else {
                release_page(saved.page, *metadata.directory);
            }
            saved = {};
        }
        lane.touched.clear();
        active_.pop_back();
        lane.active = false;
        lane.next_free = first_free_;
        first_free_ = guard.lane;
    }

    void UndoScope::commit() noexcept {
        if (active_) {
            store_->close_guard(key_, false);
            active_ = false;
        }
    }

    void UndoScope::rollback() noexcept {
        if (active_) {
            store_->close_guard(key_, true);
            active_ = false;
        }
    }
} // namespace serakki
