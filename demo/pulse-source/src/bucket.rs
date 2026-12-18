pub struct Bucket {
    tokens: f64,
    capacity: f64,
    refill_per_second: f64,
}

impl Bucket {
    pub fn new(capacity: f64, refill_per_second: f64) -> Self {
        Self {
            tokens: capacity,
            capacity,
            refill_per_second,
        }
    }

    pub fn available(&self) -> u64 {
        self.tokens.floor() as u64
    }

    pub fn try_take(&mut self) -> bool {
        self.refill();

        if self.tokens < 1.0 {
            return false;
        }

        self.tokens -= 1.0;
        true
    }

    fn refill(&mut self) {
        self.tokens = (self.tokens + self.refill_per_second).min(self.capacity);
    }
}
