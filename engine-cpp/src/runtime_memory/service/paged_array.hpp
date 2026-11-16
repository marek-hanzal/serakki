#pragma once

#include "runtime_memory/service/runtime_memory.hpp"

#include <algorithm>
#include <array>
#include <cassert>
#include <concepts>
#include <cstddef>
#include <limits>
#include <memory>
#include <memory_resource>
#include <optional>
#include <stdexcept>
#include <type_traits>
#include <utility>
#include <vector>

namespace serakki {

struct PageCopyCounters {
    std::size_t root_detachments = 0;
    std::size_t page_detachments = 0;
    std::size_t copied_bytes = 0;
};

// Canonical slot storage, not canonical iteration order. Copies pin immutable roots;
// every write detaches its shared directory path and addressed page. Mutable references never
// escape, so a later snapshot copy cannot be bypassed through an older mutable borrow. Const
// references are borrowed only until a mutating call on that same array.
template <typename T, std::size_t PageSize = 64> class PagedArray {
    static_assert(PageSize > 0);
    static_assert(std::is_nothrow_copy_constructible_v<T>);
    static_assert(std::is_nothrow_copy_assignable_v<T>);
    static_assert(std::is_nothrow_move_constructible_v<T>);
    static_assert(std::is_nothrow_move_assignable_v<T>);
    static_assert(std::is_nothrow_destructible_v<T>);

    struct Page {
        std::size_t references = 1;
        std::array<T, PageSize> values{};
    };

    // Small roots own pages directly. Large roots own branches and keep a flat
    // borrowed read index; only the addressed branch exposes its page aliases.
    static constexpr std::size_t branch_size = 32;
    struct Branch {
        Branch() = default;
        Branch(const Branch &other) noexcept : count(other.count), pages(other.pages) {
            for (std::size_t index = 0; index < count; ++index) {
                ++pages[index]->references;
            }
        }
        std::size_t references = 1;
        std::size_t count = 0;
        std::array<Page *, branch_size> pages{};
    };

    struct Root {
        explicit Root(std::pmr::memory_resource *memory) : pages(memory), extra_branches(memory) {}
        Root(const Root &other, std::pmr::memory_resource *memory)
            : size(other.size), pages(other.pages, memory), first_branch(other.first_branch),
              extra_branches(other.extra_branches, memory) {
            if (first_branch != nullptr) {
                ++first_branch->references;
                for (auto *branch : extra_branches)
                    ++branch->references;
            } else {
                for (auto *page : pages)
                    ++page->references;
            }
        }
        std::size_t references = 1;
        std::size_t size = 0;
        // Direct reads keep the original flat address path. In branched mode this
        // vector borrows Page pointers; only branches own their reference edges.
        std::pmr::vector<Page *> pages;
        Branch *first_branch = nullptr;
        std::pmr::vector<Branch *> extra_branches;
    };

  public:
    // The shared resource lease is control-plane ownership once per snapshot, never
    // per Item. It also makes a snapshot safe when its creating session is retired.
    explicit PagedArray(std::shared_ptr<RuntimeMemory> memory) : memory_(std::move(memory)) {
        if (!memory_) {
            throw std::invalid_argument("PagedArray requires a memory owner");
        }
        root_ = create<Root>(memory_.get());
    }

    PagedArray(const PagedArray &other) noexcept : memory_(other.memory_), root_(other.root_) {
        if (root_ != nullptr) {
            ++root_->references;
        }
    }

    PagedArray(PagedArray &&other) noexcept
        : memory_(std::move(other.memory_)), root_(std::exchange(other.root_, nullptr)),
          copies_(std::exchange(other.copies_, PageCopyCounters{})) {}

    PagedArray &operator=(const PagedArray &other) noexcept {
        PagedArray next(other);
        swap(next);
        return *this;
    }

    PagedArray &operator=(PagedArray &&other) noexcept {
        PagedArray next(std::move(other));
        swap(next);
        return *this;
    }

    ~PagedArray() { release_root(root_); }

    void swap(PagedArray &other) noexcept {
        memory_.swap(other.memory_);
        std::swap(root_, other.root_);
        std::swap(copies_, other.copies_);
    }

    [[nodiscard]] std::size_t size() const noexcept { return root_ == nullptr ? 0 : root_->size; }
    [[nodiscard]] const PageCopyCounters &copies() const noexcept { return copies_; }
    // A retained copy pins this root; every subsequent write detaches from it.
    [[nodiscard]] bool shares_root(const PagedArray &other) const noexcept {
        return root_ == other.root_;
    }

    [[nodiscard]] const T &at(std::size_t index) const {
        check_index(index);
        return root_->pages[index / PageSize]->values[index % PageSize];
    }

    [[nodiscard]] std::optional<std::size_t> find_index(const T &value) const
        requires std::equality_comparable<T>
    {
        const auto count = size();
        for (std::size_t begin = 0; begin < count;) {
            const auto &values = root_->pages[begin / PageSize]->values;
            const auto length = std::min(PageSize, count - begin);
            const auto end = values.begin() + length;
            const auto found = std::find(values.begin(), end, value);
            if (found != end)
                return begin + static_cast<std::size_t>(found - values.begin());
            begin += length;
        }
        return std::nullopt;
    }

    // A stored owning handle can hide aliases while its Page is shared. Detach
    // that entry before testing the pointee's owners; no mutable borrow escapes.
    void prepare_write(std::size_t index) {
        check_index(index);
        detach_root();
        static_cast<void>(writable_page(index / PageSize));
    }

    void set(std::size_t index, T value) {
        check_index(index);
        // By-value admission pins aliased payloads before either detachment.
        detach_root();
        writable_page(index / PageSize)->values[index % PageSize] = std::move(value);
    }

    void push_back(T value) {
        if (size() == std::numeric_limits<std::size_t>::max()) {
            throw std::length_error("Runtime population capacity exhausted");
        }
        // The value parameter already pins any aliased payload from this array.
        detach_root();
        const std::size_t offset = root_->size % PageSize;
        if (offset == 0) {
            append_page();
        }
        writable_page(root_->size / PageSize)->values[offset] = std::move(value);
        ++root_->size;
    }

    void pop_back() {
        if (size() == 0) {
            throw std::out_of_range("Cannot retire an empty population");
        }
        detach_root();
        const std::size_t next_size = root_->size - 1;
        if (next_size % PageSize == 0) {
            const auto page_index = next_size / PageSize;
            if (root_->first_branch == nullptr) {
                release_page(root_->pages.back());
            } else if (page_index % branch_size == 0) {
                release_branch(branch_at(page_index / branch_size));
                if (page_index == 0)
                    root_->first_branch = nullptr;
                else
                    root_->extra_branches.pop_back();
            } else {
                auto *branch = writable_branch(page_index / branch_size);
                release_page(branch->pages[--branch->count]);
                branch->pages[branch->count] = nullptr;
            }
            root_->pages.pop_back();
        } else {
            // Hidden tail values must not retain retired identity payloads. Older
            // snapshots keep their original page, including the still-live value.
            writable_page(next_size / PageSize)->values[next_size % PageSize] = T{};
        }
        root_->size = next_size;
    }

    void erase_at(std::size_t index) {
        check_index(index);
        const auto count = size();
        if (index < count - 1) {
            detach_root();
            auto next = index;
            while (next < count - 1) {
                const auto page_index = next / PageSize;
                const auto begin = page_index * PageSize;
                const auto length = std::min(PageSize, count - begin);
                auto &values = writable_page(page_index)->values;
                const auto offset = next - begin;
                std::move(values.begin() + offset + 1, values.begin() + length,
                          values.begin() + offset);
                next = begin + length;
                // Copy the next Page's first value before detaching that Page.
                // Owning values in retained snapshots must never be moved from.
                if (next < count)
                    values[length - 1] = root_->pages[page_index + 1]->values[0];
            }
        }
        pop_back();
    }

  private:
    template <typename Value, typename... Args> Value *create(Args &&...args) {
        void *storage = memory_->allocate(sizeof(Value), alignof(Value));
        try {
            return std::construct_at(static_cast<Value *>(storage), std::forward<Args>(args)...);
        } catch (...) {
            memory_->deallocate(storage, sizeof(Value), alignof(Value));
            throw;
        }
    }

    template <typename Value> void destroy(Value *value) noexcept {
        std::destroy_at(value);
        memory_->deallocate(value, sizeof(Value), alignof(Value));
    }

    void check_index(std::size_t index) const {
        if (index >= size()) {
            throw std::out_of_range("Runtime slot is outside its pinned population");
        }
    }

    void release_page(Page *page) noexcept {
        assert(page->references != 0);
        if (--page->references == 0) {
            destroy(page);
        }
    }

    void release_root(Root *root) noexcept {
        if (root != nullptr && --root->references == 0) {
            if (root->first_branch != nullptr) {
                release_branch(root->first_branch);
                for (auto *branch : root->extra_branches)
                    release_branch(branch);
            } else {
                for (auto *page : root->pages)
                    release_page(page);
            }
            destroy(root);
        }
    }

    void detach_root() {
        if (root_ == nullptr) {
            throw std::logic_error("Cannot write a moved-from runtime population");
        }
        if (root_->references == 1) {
            return;
        }
        Root *next = create<Root>(*root_, memory_.get());
        --root_->references;
        root_ = next;
        ++copies_.root_detachments;
        copies_.copied_bytes += root_->pages.size() * sizeof(Page *) +
                                root_->extra_branches.size() * sizeof(Branch *) +
                                (root_->first_branch != nullptr ? sizeof(Branch *) : 0);
    }

    void release_branch(Branch *branch) noexcept {
        assert(branch->references != 0);
        if (--branch->references == 0) {
            for (std::size_t index = 0; index < branch->count; ++index) {
                release_page(branch->pages[index]);
            }
            destroy(branch);
        }
    }

    Branch *&branch_at(std::size_t index) noexcept {
        return index == 0 ? root_->first_branch : root_->extra_branches[index - 1];
    }

    Branch *writable_branch(std::size_t index) {
        auto *branch = branch_at(index);
        if (branch->references == 1) {
            return branch;
        }
        auto *next = create<Branch>(*branch);
        --branch->references;
        branch_at(index) = next;
        // copied_bytes includes both directory tiers; pages still count value pages only.
        copies_.copied_bytes += sizeof(next->pages);
        return next;
    }

    void append_page() {
        if (root_->first_branch == nullptr && root_->pages.size() == branch_size) {
            auto *branch = create<Branch>();
            branch->count = branch_size;
            for (std::size_t index = 0; index < branch_size; ++index)
                branch->pages[index] = root_->pages[index];
            // Transfer this root's edges; retained flat roots keep theirs. A later
            // append failure may leave this valid large root with the same 32 pages.
            root_->first_branch = branch;
            copies_.copied_bytes += sizeof(branch->pages);
        }
        auto *page = create<Page>();
        try {
            root_->pages.push_back(page);
            try {
                if (root_->first_branch != nullptr) {
                    const auto page_index = root_->size / PageSize;
                    if (page_index % branch_size == 0) {
                        auto *branch = create<Branch>();
                        try {
                            root_->extra_branches.push_back(branch);
                        } catch (...) {
                            destroy(branch);
                            throw;
                        }
                        branch->pages[0] = page;
                        branch->count = 1;
                    } else {
                        auto *branch = writable_branch(page_index / branch_size);
                        branch->pages[branch->count++] = page;
                    }
                }
            } catch (...) {
                root_->pages.pop_back();
                throw;
            }
        } catch (...) {
            destroy(page);
            throw;
        }
    }

    Page *writable_page(std::size_t index) {
        // A shared Branch can hide a second page owner even when Page.references is one.
        Page *&entry = root_->first_branch != nullptr
                           ? writable_branch(index / branch_size)->pages[index % branch_size]
                           : root_->pages[index];
        Page *page = entry;
        assert(page == root_->pages[index]);
        if (page->references == 1) {
            return page;
        }
        Page *next = create<Page>(*page);
        next->references = 1;
        --page->references;
        entry = next;
        root_->pages[index] = next;
        ++copies_.page_detachments;
        copies_.copied_bytes += sizeof(next->values);
        return next;
    }

    std::shared_ptr<RuntimeMemory> memory_;
    Root *root_ = nullptr;
    PageCopyCounters copies_;
};

} // namespace serakki
