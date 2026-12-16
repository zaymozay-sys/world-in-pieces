  const promo='https://wiparena.ru/about';
  async function inviteFriend(){
    if(navigator.share){
      try{
        await navigator.share({title:'Первый среди равных',url:promo});
        return;
      }catch(e){if(e.name==='AbortError')return}
    }
    try{
      await navigator.clipboard.writeText(promo);
      message.textContent='Ссылка на страницу игры скопирована';
    }catch{
      window.prompt('Скопируйте ссылку для друга',promo);
    }
  }
  const links=make('div',{class:'psr-options'});
  links.append(button('psr-about','Об игре',()=>window.open(promo,'_blank','noopener,noreferrer')),
               button('psr-invite','Пригласить друга',inviteFriend));
  content.append(links);
