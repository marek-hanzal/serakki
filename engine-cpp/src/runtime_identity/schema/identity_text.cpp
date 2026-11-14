#include "runtime_identity/schema/identity_text.hpp"
#include "runtime_memory/service/runtime_memory.hpp"

#include <algorithm>
#include <cassert>
#include <cstddef>
#include <cstdint>
#include <limits>
#include <memory>
#include <new>
#include <span>
#include <stdexcept>
#include <utility>

namespace serakki {
namespace {

std::uint32_t next_codepoint(std::string_view source, std::size_t &index) {
    const auto lead = static_cast<unsigned char>(source[index++]);
    std::uint32_t codepoint = lead;
    std::uint32_t minimum = 0;
    unsigned continuation = 0;
    if (lead >= 0xC2 && lead <= 0xDF) {
        codepoint = lead & 0x1FU;
        minimum = 0x80;
        continuation = 1;
    } else if (lead >= 0xE0 && lead <= 0xEF) {
        codepoint = lead & 0x0FU;
        minimum = 0x800;
        continuation = 2;
    } else if (lead >= 0xF0 && lead <= 0xF4) {
        codepoint = lead & 0x07U;
        minimum = 0x10000;
        continuation = 3;
    } else if (lead >= 0x80) {
        throw std::invalid_argument("Identity is not valid UTF-8");
    }
    for (unsigned part = 0; part < continuation; ++part) {
        if (index == source.size())
            throw std::invalid_argument("Identity UTF-8 is truncated");
        const auto byte = static_cast<unsigned char>(source[index++]);
        if ((byte & 0xC0U) != 0x80U)
            throw std::invalid_argument("Identity UTF-8 continuation is invalid");
        codepoint = (codepoint << 6U) | (byte & 0x3FU);
    }
    if (codepoint < minimum || codepoint > 0x10FFFF || (codepoint >= 0xD800 && codepoint <= 0xDFFF))
        throw std::invalid_argument("Identity UTF-8 scalar is noncanonical");
    return codepoint;
}

struct TextShape {
    std::size_t units{};
    bool ascii = true;
};

TextShape inspect(std::string_view text) {
    TextShape result;
    for (std::size_t index = 0; index < text.size();) {
        const auto codepoint = next_codepoint(text, index);
        result.units += codepoint > 0xFFFF ? 2U : 1U;
        result.ascii = result.ascii && codepoint <= 0x7F;
    }
    return result;
}

void construct_order(std::string_view text, char16_t *&destination) {
    for (std::size_t index = 0; index < text.size();) {
        auto codepoint = next_codepoint(text, index);
        if (codepoint <= 0xFFFF) {
            *destination++ = static_cast<char16_t>(codepoint);
        } else {
            codepoint -= 0x10000;
            *destination++ = static_cast<char16_t>(0xD800U + (codepoint >> 10U));
            *destination++ = static_cast<char16_t>(0xDC00U + (codepoint & 0x3FFU));
        }
    }
}

} // namespace

struct IdentityText::Payload {
    Payload(std::shared_ptr<RuntimeMemory> owner, std::size_t text_size,
            std::size_t order_size) noexcept
        : memory(std::move(owner)), utf8_size(text_size), utf16_size(order_size) {}

    [[nodiscard]] char *bytes() noexcept { return utf8_data; }
    [[nodiscard]] const char *bytes() const noexcept { return utf8_data; }

    [[nodiscard]] std::size_t order_offset() const noexcept {
        const auto end = sizeof(Payload) + utf8_size;
        return utf16_size == 0
                   ? end
                   : end + (alignof(char16_t) - end % alignof(char16_t)) % alignof(char16_t);
    }

    [[nodiscard]] char16_t *order() noexcept { return utf16_data; }
    [[nodiscard]] const char16_t *order() const noexcept { return utf16_data; }

    [[nodiscard]] std::size_t allocation_bytes() const noexcept {
        return order_offset() + utf16_size * sizeof(char16_t);
    }

    std::shared_ptr<RuntimeMemory> memory;
    std::size_t references = 1;
    std::size_t utf8_size;
    std::size_t utf16_size;
    char *utf8_data = nullptr;
    char16_t *utf16_data = nullptr;
};

IdentityText IdentityText::from_parts(std::string_view first, std::string_view second,
                                      std::shared_ptr<RuntimeMemory> memory) {
    if (!memory)
        throw std::invalid_argument("IdentityText requires an owning memory lease");
    constexpr auto maximum = std::numeric_limits<std::size_t>::max();
    if (first.size() > maximum - second.size())
        throw std::length_error("Identity text capacity exhausted");
    const auto text_size = first.size() + second.size();
    const auto first_shape = inspect(first);
    const auto second_shape = inspect(second);
    const auto order_size = first_shape.ascii && second_shape.ascii
                                ? std::size_t{0}
                                : first_shape.units + second_shape.units;
    if (text_size > maximum - sizeof(Payload))
        throw std::length_error("Identity payload capacity exhausted");
    const auto text_end = sizeof(Payload) + text_size;
    const auto padding =
        order_size == 0 ? std::size_t{0}
                        : (alignof(char16_t) - text_end % alignof(char16_t)) % alignof(char16_t);
    if (text_end > maximum - padding ||
        order_size > (maximum - text_end - padding) / sizeof(char16_t))
        throw std::length_error("Identity ordering capacity exhausted");
    const auto total = text_end + padding + order_size * sizeof(char16_t);
    void *block = memory->allocate(total, alignof(Payload));
    Payload *payload = nullptr;
    try {
        // The byte array provides storage for disjoint header/text/order objects. Tail
        // offsets originate from the allocation span, never from Payload object bounds.
        auto *allocation = ::new (block) std::byte[total];
        const std::span<std::byte> storage{allocation, total};
        payload = std::construct_at(reinterpret_cast<Payload *>(storage.data()), std::move(memory),
                                    text_size, order_size);
        // Nonallocating placement array-new has no array cookie. It establishes the
        // tail arrays before pointer iteration, including their element lifetimes.
        payload->utf8_data =
            ::new (storage.subspan(sizeof(Payload), text_size).data()) char[text_size];
        auto *text = payload->utf8_data;
        if (!first.empty())
            text = std::copy(first.begin(), first.end(), text);
        if (!second.empty())
            std::copy(second.begin(), second.end(), text);
        if (order_size != 0) {
            payload->utf16_data =
                ::new (storage.subspan(text_end + padding, order_size * sizeof(char16_t))
                           .data()) char16_t[order_size];
            auto *order = payload->utf16_data;
            construct_order(first, order);
            construct_order(second, order);
        }
    } catch (...) {
        auto owner = payload == nullptr ? std::move(memory) : std::move(payload->memory);
        if (payload != nullptr)
            std::destroy_at(payload);
        owner->deallocate(block, total, alignof(Payload));
        throw;
    }
    IdentityText result;
    result.payload_ = payload;
    return result;
}

IdentityText::IdentityText(std::string_view utf8, std::shared_ptr<RuntimeMemory> memory)
    : IdentityText(from_parts(utf8, {}, std::move(memory))) {}

IdentityText::IdentityText(const IdentityText &other) noexcept : payload_(other.payload_) {
    if (payload_ != nullptr)
        ++payload_->references;
}

IdentityText::IdentityText(IdentityText &&other) noexcept
    : payload_(std::exchange(other.payload_, nullptr)) {}

IdentityText &IdentityText::operator=(IdentityText other) noexcept {
    swap(other);
    return *this;
}

IdentityText::~IdentityText() noexcept { release(); }

void IdentityText::swap(IdentityText &other) noexcept { std::swap(payload_, other.payload_); }

void IdentityText::release() noexcept {
    if (payload_ == nullptr)
        return;
    assert(payload_->references != 0);
    if (--payload_->references != 0)
        return;
    // The payload may hold the resource's final lease. Move it outside the block
    // before ending its lifetime and returning the block to that same resource.
    auto memory = std::move(payload_->memory);
    const auto total = payload_->allocation_bytes();
    if (payload_->utf16_size != 0)
        std::destroy_n(payload_->order(), payload_->utf16_size);
    std::destroy_n(payload_->bytes(), payload_->utf8_size);
    std::destroy_at(payload_);
    memory->deallocate(payload_, total, alignof(Payload));
}

bool IdentityText::present() const noexcept { return payload_ != nullptr; }

std::string_view IdentityText::text() const noexcept {
    return payload_ == nullptr ? std::string_view{}
                               : std::string_view{payload_->bytes(), payload_->utf8_size};
}

std::strong_ordering IdentityText::compare(const IdentityText &other) const noexcept {
    if (payload_ == other.payload_)
        return std::strong_ordering::equal;
    if (payload_ == nullptr)
        return std::strong_ordering::less;
    if (other.payload_ == nullptr)
        return std::strong_ordering::greater;
    if (payload_->utf16_size == 0 && other.payload_->utf16_size == 0)
        return text() <=> other.text();
    const auto size = payload_->utf16_size == 0 ? payload_->utf8_size : payload_->utf16_size;
    const auto other_size =
        other.payload_->utf16_size == 0 ? other.payload_->utf8_size : other.payload_->utf16_size;
    const auto common = std::min(size, other_size);
    for (std::size_t index = 0; index < common; ++index) {
        const auto first =
            payload_->utf16_size == 0
                ? static_cast<char16_t>(static_cast<unsigned char>(payload_->bytes()[index]))
                : payload_->order()[index];
        const auto second =
            other.payload_->utf16_size == 0
                ? static_cast<char16_t>(static_cast<unsigned char>(other.payload_->bytes()[index]))
                : other.payload_->order()[index];
        if (first < second)
            return std::strong_ordering::less;
        if (first > second)
            return std::strong_ordering::greater;
    }
    return size <=> other_size;
}

IdentityText IdentityText::prefixed(std::string_view prefix, const IdentityText &raw,
                                    std::shared_ptr<RuntimeMemory> memory) {
    if (!raw.present())
        throw std::invalid_argument("Cannot prefix an omitted raw identity");
    return from_parts(prefix, raw.text(), std::move(memory));
}

bool operator==(const IdentityText &first, const IdentityText &second) noexcept {
    if (first.payload_ == second.payload_)
        return true;
    return first.present() && second.present() && first.text() == second.text();
}

std::strong_ordering operator<=>(const IdentityText &first, const IdentityText &second) noexcept {
    return first.compare(second);
}

} // namespace serakki
