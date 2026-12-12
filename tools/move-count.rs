// Isolated experiment. No production code depends on this module.
#![no_std]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! { core::arch::wasm32::unreachable() }
static mut BOARD: [i8; 36] = [0; 36];
#[no_mangle]
pub extern "C" fn board_ptr() -> *mut i8 { core::ptr::addr_of_mut!(BOARD).cast() }
fn line(t: &[i8;36], i: usize) -> bool {
    let x = t[i];
    let c = i % 6;
    x >= 0 && ((c >= 2 && t[i-1]==x && t[i-2]==x)
        || (c > 0 && c < 5 && t[i-1]==x && t[i+1]==x)
        || (c < 4 && t[i+1]==x && t[i+2]==x)
        || (i >= 12 && t[i-6]==x && t[i-12]==x)
        || (i >= 6 && i < 30 && t[i-6]==x && t[i+6]==x)
        || (i < 24 && t[i+6]==x && t[i+12]==x))
}
#[no_mangle]
pub extern "C" fn moves() -> u64 {
    let mut t = unsafe { BOARD };
    let mut mask = 0u64;
    let mut bit = 1u64;
    for a in 0..36 {
        for b in [a+1, a+6] {
            if b >= 36 || (b == a+1 && a%6 == 5) { continue; }
            if t[a] != t[b] {
                t.swap(a,b);
                if line(&t,a) || line(&t,b) { mask |= bit; }
                t.swap(a,b);
            }
            bit <<= 1;
        }
    }
    mask
}
