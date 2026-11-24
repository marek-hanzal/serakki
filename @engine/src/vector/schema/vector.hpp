#pragma once

#include "vector/fn/buffer.hpp"
#include "vector/schema/storage.hpp"

#include <cstdint>
#include <cstring>
#include <type_traits>
#include <utility>

namespace serakki::vector {

    /*
     * Owns a contiguous sequence of trivially copyable values. InlineCapacity
     * lets common Item Counter and Interval lists fit inside their slots. Larger
     * lists keep the same access and copy semantics with an allocated array.
     */
    template <typename Value, std::uint32_t InlineCapacity> struct Vector {
        static_assert(std::is_trivially_copyable_v<Value> && std::is_trivially_copy_constructible_v<Value>);
        static_assert(InlineCapacity > 0);

        /* The number of initialized elements visible through view(). */
        std::uint32_t size = 0;

        /* Space available for elements. Values above InlineCapacity select the heap. */
        std::uint32_t capacity = InlineCapacity;

        /* The inline buffer or an owned heap pointer, selected by capacity. */
        Storage<Value, InlineCapacity> storage;

        Vector() noexcept {
            detail::activate_inline(*this);
        }

        /* Releases the heap representation when the owning slot or snapshot dies. */
        ~Vector() {
            if (capacity > InlineCapacity) {
                delete[] storage.heap;
            }
        }

        /* A snapshot owns its own values after the live slot changes or dies. */
        Vector(const Vector &source) {
            if (source.size > InlineCapacity) {
                storage.heap = new Value[source.size];
                capacity = source.size;
            } else {
                detail::activate_inline(*this);
            }
            detail::copy(*this, source);
        }

        /* Restores a copy into an existing slot, reusing its buffer when it fits. */
        Vector &operator=(const Vector &source) {
            if (this == &source) {
                return *this;
            }
            reserve(*this, source.size);
            detail::copy(*this, source);
            return *this;
        }

        /* Slot storage transfers ownership during relocation. */
        Vector(Vector &&source) noexcept {
            *this = std::move(source);
        }

        /* Transfers the live sequence and leaves the source empty and reusable. */
        Vector &operator=(Vector &&source) noexcept {
            if (this == &source) {
                return *this;
            }
            if (capacity > InlineCapacity) {
                delete[] storage.heap;
            }
            if (source.capacity > InlineCapacity) {
                storage.heap = source.storage.heap;
                detail::activate_inline(source);
            } else {
                detail::activate_inline(*this);
                if (source.size != 0) {
                    std::memcpy(storage.inline_bytes, source.storage.inline_bytes, sizeof(Value) * source.size);
                }
            }
            size = std::exchange(source.size, 0);
            capacity = std::exchange(source.capacity, InlineCapacity);
            return *this;
        }
    };

} // namespace serakki::vector
