// Offline swap heuristic. Input is two 36-byte arrays, types followed by values.
static mut BOARD: [u8; 72] = [0; 72];
#[no_mangle]
pub extern "C" fn board() -> *mut u8 {
    &raw mut BOARD as *mut u8
}

#[no_mangle]
pub extern "C" fn score(a: usize, b: usize, home: u8, weight: i32, magic: i32) -> i32 {
    if a >= 36 || b >= 36 {
        return -1;
    }
    // Single-threaded WebAssembly. Copy once, never mutate caller input.
    let mut data = unsafe { BOARD };
    data.swap(a, b);
    data.swap(36 + a, 36 + b);
    let mut hit = [false; 36];
    let mut extra = 0;
    for i in [a, b] {
        let gem = data[i];
        if gem > 3 {
            continue;
        }
        for step in [1, 6] {
            let mut lo = i;
            let mut hi = i;
            while lo >= step && (step == 6 || lo % 6 != 0) && data[lo - step] == gem {
                lo -= step;
            }
            while hi + step < 36 && (step == 6 || hi % 6 != 5) && data[hi + step] == gem {
                hi += step;
            }
            if hi - lo >= 2 * step {
                if hi - lo >= 3 * step {
                    extra = 35
                }
                for j in (lo..=hi).step_by(step) {
                    hit[j] = true;
                }
            }
        }
    }
    let mut value = extra;
    for i in 0..36 {
        if hit[i] {
            let base = if data[i] == 3 || magic != 0 { 8 } else { 2 };
            value += (base + if data[i] == home { weight } else { 0 }) * i32::from(data[36 + i]);
        }
    }
    value
}
