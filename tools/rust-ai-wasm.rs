// Experimental fixed-depth ordinary move search. Not linked into the game.
const N:usize=6;
#[derive(Clone,Copy)] struct Board { t:[i8;36], v:[u8;36] }
#[derive(Clone)] struct Candidate { a:usize,b:usize,board:Board,score:f64,dmg:i32,extra:bool }
#[derive(Clone,Copy)] struct Config { root:usize, beams:[usize;3] }
fn config(l:usize)->Config { Config{root:6+l/10,beams:[4+l/34,3+l/50,3]} }
fn has_line(t:&[i8;36])->bool {
    for a in 0..36 { let c=t[a]; if c<0{continue;}
        if a%6<4 && t[a+1]==c && t[a+2]==c{return true;}
        if a/6<4 && t[a+6]==c && t[a+12]==c{return true;}
    } false
}
fn bonus(t:&[i8;36])->[u8;36]{
    let mut out=[0;36];
    for axis in 0..2 { for line in 0..N {
        let idx=|p:usize| if axis==0 {line*N+p} else {p*N+line};
        let mut p=0;
        while p<N {
            let color=t[idx(p)]; if color<0 {p+=1;continue;}
            let mut e=p+1; while e<N && t[idx(e)]==color {e+=1;}
            let n=e-p; let m=match n{3=>1,4=>2,5=>3,6=>10,_=>0};
            for k in p..e {let i=idx(k);out[i]=out[i].max(m);}
            p=e;
        }
    }} out
}
fn compact(b:&mut Board,down:bool){
    for line in 0..N {
        let idx=|p:usize| if down{p*N+line}else{line*N+p};
        let mut w=N;
        for p in (0..N).rev(){let a=idx(p);if b.t[a]>=0{
            w-=1;let z=idx(w); if a!=z{b.t[z]=b.t[a];b.v[z]=b.v[a];b.t[a]=-1;b.v[a]=0;}
        }}
    }
}
fn resolve(b:&mut Board)->([i32;4],bool){
    let mut gains=[0;4];let mut extra=false;
    loop {
        let mut bon=bonus(&b.t); if bon.iter().all(|&x|x==0){break;}
        let mut queue=[0usize;36];let mut end=0;let mut start=0;
        for i in 0..36{if bon[i]>0&&b.t[i]==3&&b.v[i]==5{queue[end]=i;end+=1;}}
        while start<end{let i=queue[start];start+=1;let r=(i/6) as i32;let c=(i%6) as i32;
            for dr in -1..=1{for dc in -1..=1{
                let rr=r+dr;let cc=c+dc;if !(0..6).contains(&rr)||!(0..6).contains(&cc){continue;}
                let j=(rr*6+cc) as usize;
                if b.t[j]<0||bon[j]>0{continue;}bon[j]=1;
                if b.t[j]==3&&b.v[j]==5{queue[end]=j;end+=1;}
            }}
        }
        for i in 0..36{if bon[i]>0{gains[b.t[i] as usize]+=i32::from(b.v[i])*i32::from(bon[i]);extra|=bon[i]>1;b.t[i]=-1;b.v[i]=0;}}
        compact(b,true);compact(b,false);
    }(gains,extra)
}
fn expand(board:Board,magic:bool,want:[f64;3],locked:&[u8;36])->Vec<Candidate>{
    let mut out=Vec::with_capacity(60);
    for a in 0..36{for dest in [if a%6<5{Some(a+1)}else{None},if a/6<5{Some(a+6)}else{None}]{
        if let Some(b)=dest{if board.t[a]==board.t[b]||locked[a]!=0||locked[b]!=0{continue;}
            let mut next=board;next.t.swap(a,b);if !has_line(&next.t){continue;}
            next.v.swap(a,b);let (g,extra)=resolve(&mut next);
            let w=if magic{3.0}else{0.3};
            let score=g[0] as f64*w+g[1] as f64*w+g[2] as f64*w+g[3] as f64*3.0
                +(g[0] as f64*want[0]+g[1] as f64*want[1]+g[2] as f64*want[2])+if extra{4.0}else{0.0};
            let dmg=if magic{g.iter().sum()}else{g[3]};
            out.push(Candidate{a,b,board:next,score,dmg,extra});
        }
    }}
    out.sort_by(|a,b|b.score.partial_cmp(&a.score).unwrap());out
}
fn follow(c:&Candidate,depth:usize,me:f64,opp:f64,ply:usize,cfg:Config,want:[f64;3],own:bool)->f64{
    if c.extra{c.score+negamax(c.board,depth,me,opp-c.dmg as f64,ply,cfg,want,own)}
    else{c.score-negamax(c.board,depth,opp-c.dmg as f64,me,ply,cfg,want,!own)}
}
fn negamax(b:Board,depth:usize,me:f64,opp:f64,ply:usize,cfg:Config,want:[f64;3],own:bool)->f64{
    if depth==0{return 0.0;}let mut cand=expand(b,false,if own{want}else{[0.0;3]},&[0;36]);if cand.is_empty(){return 0.0;}
    cand.truncate(cfg.beams[ply.min(2)]);
    cand.iter().map(|c|if c.dmg as f64>=opp{100000.0+c.score}else{follow(c,depth-1,me,opp,ply+1,cfg,want,own)}).fold(f64::NEG_INFINITY,f64::max)
}
fn rank(b:Board,depth:usize,me:f64,opp:f64,cfg:Config,magic:bool,want:[f64;3],locked:&[u8;36])->Vec<(usize,usize,f64)>{
    let mut cand=expand(b,magic,want,locked);if depth>1{cand.truncate(cfg.root);}
    let mut out:Vec<_>=cand.iter().map(|c|(c.a,c.b,if c.dmg as f64>=opp{100000.0+c.score}else if depth==1{c.score}else{follow(c,depth-1,me,opp,1,cfg,want,true)})).collect();
    out.sort_by(|a,b|b.2.partial_cmp(&a.2).unwrap());out
}

// ABI v1. Each instance owns its input and output memory.
const INPUT_BYTES: usize = 152;
const OUTPUT_BYTES: usize = 601;

fn evaluate_record(r: &[u8; INPUT_BYTES], out: &mut [u8; OUTPUT_BYTES]) -> Option<usize> {
    let level = r[72];
    let depth = r[73];
    let mode = r[74];
    let operation = r[75];
    if !(1..=100).contains(&level) || !(1..=4).contains(&depth)
        || depth > 1 + (level - 1) / 25 || mode > 1 || operation > 2 {
        return None;
    }

    let mut board = Board { t: [-1; 36], v: [0; 36] };
    for i in 0..36 {
        let color = r[i];
        let value = r[i + 36];
        if color > 4 || (color == 0) != (value == 0) {
            return None;
        }
        board.t[i] = color as i8 - 1;
        board.v[i] = value;
    }
    let read_f64 = |off: usize| f64::from_le_bytes(r[off..off + 8].try_into().unwrap());
    let me = read_f64(76);
    let opp = read_f64(84);
    let mut want = [read_f64(92), read_f64(100), read_f64(108)];
    let locked: &[u8; 36] = r[116..152].try_into().unwrap();
    if ![me, opp].iter().chain(want.iter()).all(|v| v.abs() <= 1e12)
        || locked.iter().any(|&v| v > 1) {
        return None;
    }
    if !want.iter().any(|&v| v > 0.0) {
        want = [0.0; 3];
    }

    let cfg = config(level as usize);
    if operation != 0 {
        if mode != 0 || depth == 4 || locked.iter().any(|&v| v != 0) {
            return None;
        }
        let score = negamax(board, depth as usize, me, opp, 1, cfg, want, operation == 1);
        out[..8].copy_from_slice(&score.to_le_bytes());
        return Some(8);
    }

    let ranked = rank(board, depth as usize, me, opp, cfg, mode == 1, want, locked);
    out[0] = ranked.len() as u8;
    let mut offset = 1;
    for (a, b, score) in ranked {
        out[offset] = a as u8;
        out[offset + 1] = b as u8;
        out[offset + 2..offset + 10].copy_from_slice(&score.to_le_bytes());
        offset += 10;
    }
    Some(offset)
}

#[cfg(target_arch = "wasm32")]
mod wasm {
    use super::*;

    static mut INPUT: [u8; INPUT_BYTES] = [0; INPUT_BYTES];
    static mut OUTPUT: [u8; OUTPUT_BYTES] = [0; OUTPUT_BYTES];

    #[no_mangle]
    pub extern "C" fn abi_version() -> u32 { 1 }

    #[no_mangle]
    pub extern "C" fn input_ptr() -> *mut u8 { std::ptr::addr_of_mut!(INPUT).cast() }

    #[no_mangle]
    pub extern "C" fn output_ptr() -> *mut u8 { std::ptr::addr_of_mut!(OUTPUT).cast() }

    #[no_mangle]
    pub extern "C" fn rank_record() -> i32 {
        let input = unsafe { std::ptr::addr_of!(INPUT).read() };
        let mut output = [0; OUTPUT_BYTES];
        let Some(size) = evaluate_record(&input, &mut output) else { return -1 };
        unsafe { std::ptr::addr_of_mut!(OUTPUT).write(output); }
        size as i32
    }
}

#[cfg(not(target_arch = "wasm32"))]
fn main() -> std::io::Result<()> {
    use std::io::{self, Read, Write};

    let mut input = io::BufReader::new(io::stdin().lock());
    let mut output = io::BufWriter::new(io::stdout().lock());
    let mut record = [0; INPUT_BYTES];
    let mut result = [0; OUTPUT_BYTES];
    while input.read(&mut record[..1])? != 0 {
        input.read_exact(&mut record[1..])?;
        let size = evaluate_record(&record, &mut result).unwrap_or(0);
        output.write_all(&(size as u16).to_le_bytes())?;
        output.write_all(&result[..size])?;
    }
    output.flush()
}
