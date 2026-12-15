'use strict';
const games=new Map([['hm',['Хрупкий мир','wipgame.ru']],['psr',['Первый среди равных','wiparena.ru']]]);
module.exports=function mail(transport){
  return async function deliver({email,game,code}){
    if(!games.has(game)||typeof code!=='string'||!/^\d{6}$/.test(code)||
      typeof email!=='string'||!(/^[a-z0-9._%+-]{1,64}@[a-z0-9.-]+\.[a-z]{2,63}$/i.test(email)))throw Error('invalid_mail');
    const [name,domain]=games.get(game);
    const title='Код входа в игру «'+name+'»';
    const note='Код действует 10 минут. Никому его не сообщайте.';
    const help='Если вы не запрашивали код, проигнорируйте это письмо.';
    const result=await transport.sendMail({
      from:{name:'World in Pieces',address:'noreply@wipgame.ru'},to:{address:email},subject:title,
      text:[title,domain,code,note,help].join('\n\n'),
      html:`<div lang="ru" style="max-width:480px;margin:auto;padding:28px;background:#182330;color:#fff5da;font:16px/1.55 Arial,sans-serif">
      <div style="color:#e4c78d">${domain}</div><h1 style="font:26px Georgia,serif">${title}</h1>
      <p style="background:#fff5da;color:#192431;font:bold 32px monospace;letter-spacing:5px;text-align:center;padding:16px">${code}</p>
      <p>${note}</p><p style="font-size:14px;color:#cbd5df">${help}</p></div>`
    });
    if(!result?.accepted?.includes(email))throw Error('delivery');
  };
};
