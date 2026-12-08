// Standalone experiment only. Input: 36 bytes per board (0=empty, 1..4=colors).
// Output: 9 bytes per board, bit 2*a = right, bit 2*a+1 = down.
use std::io::{self, Read, Write};
use std::time::Instant;
fn has_line(b: &[u8;36]) -> bool {
    for r in 0..6 {
        for c in 0..6 {
            let a=r*6+c; let t=b[a];
            if t==0 {continue;}
            if c<4 && b[a+1]==t && b[a+2]==t {return true;}
            if r<4 && b[a+6]==t && b[a+12]==t {return true;}
        }
    }
    false
}
fn legal_mask(b: &mut [u8;36]) -> [u8;9] {
    let mut out=[0u8;9];
    for a in 0..36 {
        for (dir,dest) in [(0,if a%6<5 {Some(a+1)} else {None}),(1,if a/6<5 {Some(a+6)} else {None})] {
            if let Some(z)=dest {
                if b[a]==b[z] {continue;}
                b.swap(a,z);
                if has_line(b) {let bit=2*a+dir; out[bit/8] |= 1<<(bit%8);}
                b.swap(a,z);
            }
        }
    }
    out
}
fn main() -> io::Result<()> {
    let mut data=Vec::new(); io::stdin().read_to_end(&mut data)?;
    if data.len()%36!=0 || data.iter().any(|&x| x>4) {return Err(io::Error::new(io::ErrorKind::InvalidData,"invalid boards"));}
    let mut result=Vec::with_capacity(data.len()/4);
    let t=Instant::now();
    for chunk in data.chunks_exact(36) {
        let mut b: [u8;36]=chunk.try_into().unwrap();
        result.extend_from_slice(&legal_mask(&mut b));
    }
    eprintln!("kernel_ms={:.6}",t.elapsed().as_secs_f64()*1000.0);
    io::stdout().write_all(&result)
}
