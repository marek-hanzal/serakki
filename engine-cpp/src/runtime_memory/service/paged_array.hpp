#pragma once

#include "runtime_memory/service/runtime_memory.hpp"

#include <array>
#include <cassert>
#include <cstddef>
#include <limits>
#include <memory>
#include <memory_resource>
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
// every write detaches the root and addressed page. Mutable references never escape,
// so a later snapshot copy cannot be bypassed through an older mutable borrow.
// Const references are borrowed only until a mutating call on that same array.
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

    struct Root {
        explicit Root(std::pmr::memory_resource *memory) : pages(memory) {}
        Root(const Root &other, std::pmr::memory_resource *memory)
            : size(other.size), pages(other.pages, memory) {
            for (Page *page : pages) {
                ++page->references;
            }
        }
        std::size_t references = 1;
        std::size_t size = 0;
        std::pmr::vector<Page *> pages;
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
            Page *page = create<Page>();
            try {
                root_->pages.push_back(page);
            } catch (...) {
                destroy(page);
                throw;
            }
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
            release_page(root_->pages.back());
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
        for (std::size_t next = index + 1; next < size(); ++next) {
            set(next - 1, at(next));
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
            for (Page *page : root->pages) {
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
        copies_.copied_bytes += root_->pages.size() * sizeof(Page *);
    }

    Page *writable_page(std::size_t index) {
        Page *page = root_->pages[index];
        if (page->references == 1) {
            return page;
        }
        Page *next = create<Page>(*page);
        next->references = 1;
        --page->references;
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
