// Temporary guest entry for the two deployed clients, removed on their next release.
function guestCabinet(game){
  const arena=game==='psr';
  const read=()=>arena?window.PSRProgressStore?.read():typeof Profile==='undefined'?null:Profile.data;
  if(arena){
    const add=()=>{
      const anchor=document.getElementById('psr-export-save');
      if(!anchor||document.getElementById('wip-account'))return;
      const b=document.createElement('button');
      b.id='wip-account';b.className='psr-small-action';b.type='button';
      b.textContent='Личный кабинет';
      anchor.before(b);
    };
    new MutationObserver(changes=>{
      if(changes.some(c=>Array.from(c.addedNodes).some(n=>n.nodeType===1&&(n.id==='psr-export-save'||n.querySelector('#psr-export-save')))))add();
    }).observe(document.body,{childList:true,subtree:true});
    add();
  }
  installCabinet({game,read,level:xp=>Hero.levelOf(xp),
    async api(){throw Error('guest')},
    download(){
      const data=arena?window.PSRProgressStore.exportSave():Profile.exportSave();
      if(!data||read()?.battle)throw Error('busy');
      const a=document.createElement('a');
      a.href=URL.createObjectURL(new Blob([data],{type:'application/json'}));
      a.download=game+'-'+new Date().toISOString().slice(0,10)+'.json';
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    }});
}
