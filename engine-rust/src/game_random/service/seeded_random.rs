/// SplitMix64 over an explicit UTF-8 seed. This is gameplay randomness, never identity entropy.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SeededRandom {
    cursor: u64,
}

impl SeededRandom {
    pub fn new(seed: &str) -> Self {
        let cursor = seed.bytes().fold(0xcbf29ce484222325_u64, |hash, byte| {
            (hash ^ u64::from(byte)).wrapping_mul(0x100000001b3)
        });
        Self { cursor }
    }

    pub fn next_u64(&mut self) -> u64 {
        self.cursor = self.cursor.wrapping_add(0x9e3779b97f4a7c15);
        let mut value = self.cursor;
        value = (value ^ (value >> 30)).wrapping_mul(0xbf58476d1ce4e5b9);
        value = (value ^ (value >> 27)).wrapping_mul(0x94d049bb133111eb);
        value ^ (value >> 31)
    }

    #[expect(
        clippy::cast_precision_loss,
        reason = "Shifting by 11 retains at most 53 bits, all exactly representable in the f64 significand."
    )]
    pub fn next_f64(&mut self) -> f64 {
        (self.next_u64() >> 11) as f64 / 9_007_199_254_740_992.0
    }
}
