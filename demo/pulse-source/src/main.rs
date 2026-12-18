use pulse::bucket::Bucket;

fn main() {
    let mut bucket = Bucket::new(10.0, 5.0);
    println!("pulse ready: {} tokens available", bucket.available());
}
