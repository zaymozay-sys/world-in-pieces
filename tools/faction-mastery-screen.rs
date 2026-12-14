// Experimental fixed-depth ordinary move search. Not linked into the game.
const N:usize=6;
#[derive(Clone,Copy)] struct Board { t:[i8;36], v:[u8;36] }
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

 // Board stress screen: independent ability activations, not a full battle.
 #[derive(Clone,Copy)] struct Rng(u32);
 impl Rng {
   fn next(&mut self)->u32 {self.0=self.0.wrapping_add(0x6d2b79f5);let mut t=self.0; t=(t^(t>>15)).wrapping_mul(1|t);t=(t.wrapping_add((t^(t>>7)).wrapping_mul(61|t)))^t;t^(t>>14)}
   fn pick(&mut self,n:usize)->usize{((self.next() as u64*n as u64)>>32) as usize}
 }
 fn line_at(b:&Board,i:usize,color:i8)->bool{
   for step in [1,6]{for off in -2i32..=0 {let mut ok=true;
     for k in 0..3 {let d=off+k;let r=i as i32/6+if step==6{d}else{0};let c=i as i32%6+if step==1{d}else{0};
       if !(0..6).contains(&r)||!(0..6).contains(&c)|| (d!=0&&b.t[(r*6+c) as usize]!=color){ok=false;break;}
     }if ok{return true;}
   }}false
 }
 fn legal(b:Board)->bool{
   for a in 0..36 { for z in [if a%6<5{Some(a+1)}else{None},if a<30{Some(a+6)}else{None}]{
     if let Some(z)=z{if b.t[a]!=b.t[z]{let mut t=b.t;t.swap(a,z);if has_line(&t){return true;}}}
   }} false
 }
 fn board(r:&mut Rng)->Board{
   loop {let mut b=Board{t:[-1;36],v:[0;36]};
     for i in 0..36{let mut opts=[0i8;4];let mut n=0;for c in 0..4{if !line_at(&b,i,c){opts[n]=c;n+=1;}}
       b.t[i]=opts[r.pick(n)];let x=r.pick(100);b.v[i]=if x<5{5}else if x<17{3}else{1};
     }if legal(b){return b;}
   }
 }
 fn near(i:usize)->Vec<usize>{let mut v=Vec::new();if i>=6{v.push(i-6)}if i<30{v.push(i+6)}if i%6>0{v.push(i-1)}if i%6<5{v.push(i+1)}v}
 fn growth(b:Board,tier:usize,variant:usize,r:&mut Rng)->(i32,i32,bool,i32){
   let value=if tier==0{3}else{5};
   let count=if variant==0||tier<2{3}else if (variant>=2&&tier==9)||r.pick(100)<(tier-1)*10{4}else{3};
   // Baseline approximates current sim's center policy; hybrid chooses one/two neighbors
   // using look-ahead, optimizing immediate emerald yield (stress bound, not player average).
   let mut center=0;let mut score=-1;
   for i in 0..36 {let s=i32::from(b.t[i]!=2)+2*near(i).iter().filter(|&&j|b.t[j]==2).count() as i32;if s>score{score=s;center=i;}}
   let mut ns=near(center);let mut picks=vec![center];
   while picks.len()<count && !ns.is_empty(){
     let selected=if variant>=2&&tier>=3&&picks.len()<=if tier>=5{2}else{1}{
       let mut best=0;let mut sc=-1;
       for (k,&j) in ns.iter().enumerate(){let mut c=b;for &x in picks.iter().chain(std::iter::once(&j)){c.t[x]=2;c.v[x]=value;}
         let (g,_)=resolve(&mut c);if g[2]>sc{sc=g[2];best=k;}}
       best
     }else{r.pick(ns.len())};
     picks.push(ns.remove(selected));
   }
   let mut c=b;for j in picks{c.t[j]=2;c.v[j]=value;}
   let (g,_)=resolve(&mut c);(g[2],g[3],g[2]>=15,g[2].min(match variant{2=>14,3|5=>5,4|6=>8,_=>15}))
 }
 fn hammer(b:Board,tier:usize,variant:usize,r:&mut Rng)->(i32,i32,bool,i32){
   let mut c=b;let mut cand:Vec<_>=(0..36).filter(|&i|c.t[i]!=3).collect();
   let mut count=0;let mut high=0;
   // Local region target: prefer most existing obsidian in 3x3, tie by cell index.
   let mut preferred=[false;36];
   if (variant==2||variant>=5)&&tier>=5{let region=|j:usize,i:usize|(j as i32/6-i as i32/6).abs()<=1&&(j as i32%6-i as i32%6).abs()<=1;
     let mut center=0;let mut score=-1;for i in 0..36{let x=(0..36).filter(|&j|region(j,i)&&b.t[j]==3).count() as i32;if x>score{center=i;score=x;}}
     if variant==2{cand.retain(|&j|region(j,center));}else{for &j in &cand{preferred[j]=region(j,center);}}
   }
   while count<3&&!cand.is_empty(){let local:Vec<_>=cand.iter().enumerate().filter(|&(_, &j)|preferred[j]).map(|(k,_)|k).collect();let k=if local.is_empty(){r.pick(cand.len())}else{local[r.pick(local.len())]};let i=cand.remove(k);if line_at(&c,i,3){continue;}
     // Numeric: expected number of upgraded stones 0..1.8. Hybrid: 0/1/2/3 on 31/71/91.
     let up=if variant==0{false}else if variant==1{let p=tier*20;count<p/100||(count==p/100&&r.pick(100)<p%100)}
      else{count<if tier>=9{3}else if tier>=7{2}else if tier>=3{1}else{0}};
     c.t[i]=3;c.v[i]=if up{5}else{3};high+=i32::from(up);count+=1;
   }
   assert!(!has_line(&c.t)); // never creates immediate matches
   let mut best=0;
   for a in 0..36 {for z in [if a%6<5{Some(a+1)}else{None},if a<30{Some(a+6)}else{None}]{
     if let Some(z)=z{if c.t[a]!=c.t[z]{let mut t=c;t.t.swap(a,z);if !has_line(&t.t){continue;}t.v.swap(a,z);let(g,_)=resolve(&mut t);best=best.max(g[3]);}}
   }}
   (high,best,!legal(c),count as i32)
 }
 fn main(){
   let n:usize=std::env::args().nth(1).unwrap_or("10000".into()).parse().unwrap();assert!(n>0&&n<=100000);
   println!("tier,variant,n,growth_emerald_mean,growth_onyx_mean,growth_recharge_pct,hammer_x5_mean,hammer_best_onyx_mean,hammer_no_moves_pct,growth_effective_charge_mean,hammer_converted_mean");
   for tier in 0..10{let mut sums=[[0i64;8];7];let mut rng=Rng(294+tier as u32);
     for _ in 0..n{let b=board(&mut rng);let seed=rng.next();
       for variant in 0..7{let (e,o,re,charge)=growth(b,tier,variant,&mut Rng(seed));let (h,d,dead,converted)=hammer(b,tier,variant,&mut Rng(seed^0xabcdef12));let s=&mut sums[variant];s[0]+=e as i64;s[1]+=o as i64;s[2]+=re as i64;s[3]+=h as i64;s[4]+=d as i64;s[5]+=dead as i64;s[6]+=charge as i64;s[7]+=converted as i64;if variant>=3{assert!(charge<=if variant==3||variant==5{5}else{8});}}
     }
     for (v,s) in sums.iter().enumerate(){let a=|i:usize|s[i] as f64/n as f64;println!("{},{},{},{:.4},{:.4},{:.4},{:.4},{:.4},{:.4},{:.4},{:.4}",tier+1,v,n,a(0),a(1),a(2)*100.,a(3),a(4),a(5)*100.,a(6),a(7));}
   }
 }
