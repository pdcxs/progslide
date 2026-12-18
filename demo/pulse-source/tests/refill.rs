use pulse::bucket::Bucket;

#[test]
fn refills_before_checking_a_request() {
    let mut bucket = Bucket::new(2.0, 1.0);

    assert!(bucket.try_take());
    assert!(bucket.try_take());

    // The bucket starts empty, but refills before the next check.
    assert!(bucket.try_take());
    assert_eq!(bucket.available(), 0);
}
