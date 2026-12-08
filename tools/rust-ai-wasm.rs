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
fn expand(board:Board)->Vec<Candidate>{
    let mut out=Vec::with_capacity(60);
    for a in 0..36{for dest in [if a%6<5{Some(a+1)}else{None},if a/6<5{Some(a+6)}else{None}]{
        if let Some(b)=dest{if board.t[a]==board.t[b]{continue;}
            let mut next=board;next.t.swap(a,b);if !has_line(&next.t){continue;}
            next.v.swap(a,b);let (g,extra)=resolve(&mut next);
            let score=g[0] as f64*0.3+g[1] as f64*0.3+g[2] as f64*0.3+g[3] as f64*3.0+if extra{4.0}else{0.0};
            out.push(Candidate{a,b,board:next,score,dmg:g[3],extra});
        }
    }}
    out.sort_by(|a,b|b.score.partial_cmp(&a.score).unwrap());out
}
fn follow(c:&Candidate,depth:usize,me:i32,opp:i32,ply:usize,cfg:Config)->f64{
    if c.extra{c.score+negamax(c.board,depth,me,opp-c.dmg,ply,cfg)}
    else{c.score-negamax(c.board,depth,opp-c.dmg,me,ply,cfg)}
}
fn negamax(b:Board,depth:usize,me:i32,opp:i32,ply:usize,cfg:Config)->f64{
    if depth==0{return 0.0;}let mut cand=expand(b);if cand.is_empty(){return 0.0;}
    cand.truncate(cfg.beams[ply.min(2)]);
    cand.iter().map(|c|if c.dmg>=opp{100000.0+c.score}else{follow(c,depth-1,me,opp,ply+1,cfg)}).fold(f64::NEG_INFINITY,f64::max)
}
fn rank(b:Board,depth:usize,me:i32,opp:i32,cfg:Config)->Vec<(usize,usize,f64)>{
    let mut cand=expand(b);if depth>1{cand.truncate(cfg.root);}
    let mut out:Vec<_>=cand.iter().map(|c|(c.a,c.b,if c.dmg>=opp{100000.0+c.score}else if depth==1{c.score}else{follow(c,depth-1,me,opp,1,cfg)})).collect();
    out.sort_by(|a,b|b.2.partial_cmp(&a.2).unwrap());out
}

// Fixed-size, single-instance, synchronous ABI used only by the browser benchmark.
// JS writes one 76-byte record; result is length + up to 60 (a,b,f64) records.
static mut INPUT:[u8;76]=[0;76];
static mut OUTPUT:[u8;601]=[0;601];
#[no_mangle] pub extern "C" fn input_ptr()->*mut u8 {std::ptr::addr_of_mut!(INPUT).cast::<u8>()}
#[no_mangle] pub extern "C" fn output_ptr()->*mut u8 {std::ptr::addr_of_mut!(OUTPUT).cast::<u8>()}
#[no_mangle] pub extern "C" fn rank_record()->i32 {
    let r=unsafe{std::ptr::addr_of!(INPUT).read()};
    if r[..36].iter().any(|&x|x>4)||!(1..=100).contains(&r[72])||!(1..=4).contains(&r[73]){return -1;}
    let mut b=Board{t:[-1;36],v:[0;36]};
    for i in 0..36{b.t[i]=r[i] as i8-1;b.v[i]=r[i+36];}
    let ranked=rank(b,r[73] as usize,r[74] as i32,r[75] as i32,config(r[72] as usize));
    let mut out=[0u8;601];out[0]=ranked.len() as u8;
    let mut offset=1;
    for (a,z,v) in ranked {out[offset]=a as u8;out[offset+1]=z as u8;out[offset+2..offset+10].copy_from_slice(&v.to_le_bytes());offset+=10;}
    unsafe{std::ptr::addr_of_mut!(OUTPUT).write(out);}
    offset as i32
}
