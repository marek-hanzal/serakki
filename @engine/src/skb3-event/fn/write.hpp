#pragma once

#include "record/schema/record.hpp"

namespace neon {
class Skb3Writer;
}

namespace serakki::record {
class Records;
}

namespace serakki::skb3::event {

/*
 * Appends the tag and positional payload of one Record selected by Session
 * for the command reply. The Record must be filled and belong to records.
 * For item:removed, records supplies the Item snapshot captured at removal
 * so the reply carries its state even after the Item has left the Runtime.
 */
void write(neon::Skb3Writer &writer, const serakki::record::Record &record, const serakki::record::Records &records);

}
