// Shared by the map and Arena. Numeric IDs are stable across client versions.
(function(){
 if(window.HMBrotherhood)return;
 const moods=['Обычный статус','Готов к поединку','Исследую мир','Скоро вернусь','Занят','Не беспокоить · 30 минут'];
 const groups={
  'Встреча':['Привет!','Рад встрече!','Как дела?','Всё отлично!','Добро пожаловать!','Давно не виделись!','Я здесь','С возвращением!','Хорошего дня!','До встречи!'],
  'Карта':['Встретимся у Арены','Я у Маяка','Иду к замку','Жду у башни','Я на острове','Загляну в лавку','Иду к кузнецу','Осматриваю окрестности','Вернусь на карту','Увидимся у входа'],
  'Арена':['Кто хочет сразиться?','Приглашайте на бой','Готов к реваншу','Сыграем без рейтинга?','Начинаю поиск боя','Смотрю трансляцию','Посмотрите мой повтор','Ещё один бой?','Последний бой на сегодня','Удачи на Арене!'],
  'Время':['Подождите минутку','Вернусь через пять минут','Вернусь через десять минут','Ещё в бою','Заканчиваю задание','Меняю экипировку','Восстанавливаю связь','Нужна пауза','Давайте позже','На сегодня всё'],
  'Ответы':['Да!','Нет, спасибо','Согласен!','Уже иду','Пока не готов','В следующий раз','Понял!','Всё в порядке','Прошу прощения','Спасибо за приглашение!'],
  'Поддержка':['Хороший бой!','Отличный ход!','Сильная игра!','Поздравляю с победой!','Вот это поворот!','Было непросто!','Удачи в пути!','Спасибо за игру!','До реванша!','Отличная команда!'],
  'Благодарность':['Спасибо за помощь!','Благодарю за совет!','Спасибо за реванш!','Спасибо, что подождал!','Спасибо за поддержку!','Спасибо за встречу!'],
  'Впечатления':['Ура!','Невероятно!','Как неожиданно!','Вот это удача!','Чуть-чуть не хватило!','Я в восторге!'],
  'Вызовы':['Сыграем без рейтинга?','Предлагаю реванш','Жду твоего вызова','Приму бой через минуту','Позови после боя','На сегодня закончу']
 };
 groups['Эмоции']=['Приветствую','Уважение','Спасибо','Бросаю вызов','Удачи','Отличный ход','До встречи','Восхищаюсь','Вперёд','Мир','Браво','Салют'];
 const phrases=['',...Object.values(groups).flat()];
 function describe(p){
  return [moods[p.mood]&&p.mood?moods[p.mood]:'',phrases[p.phrase]?'«'+phrases[p.phrase]+'»':''].filter(Boolean).join(' · ');
 }
 function controls(host,api){
  const element=(parent,tag,text)=>{
   const n=document.createElement(tag);n.textContent=text;parent.append(n);return n;
  };
  const box=element(host,'details','');
  element(box,'summary','Мой статус и сигналы');
  element(box,'p','Видят все друзья. Статус действует 30 минут в сети, сигнал — 3 минуты. Новый заменяет предыдущий.');
  const note=document.createElement('p');note.setAttribute('role','status');
  for(const kind of ['mood','signal']){
   const status=kind==='mood',select=element(box,'select','');
   select.setAttribute('aria-label',status?'Мой статус':'Сигнал друзьям');
   select.style.cssText='display:block;width:100%;max-width:100%;min-height:44px;font-size:16px;color:#ffe8b5;background:#302016;border:1px solid #bc9758;border-radius:8px';
   let i=0;
   function option(parent,text){element(parent,'option',text).value=i++}
   if(status)moods.forEach(m=>option(select,m));
   else{
    option(select,'Убрать сигнал');
    for(const [name,items] of Object.entries(groups)){
     const group=element(select,'optgroup','');group.label=name;
     items.forEach(text=>option(group,text));
    }
   }
   if(!status&&window.HMCall){
    const tray=element(box,'details','');tray.className='call-box';element(tray,'summary','Эмоции · выбрать');
    groups['Эмоции'].forEach((name,n)=>{
     const b=element(tray,'button','');b.type='button';b.title=name;b.setAttribute('aria-label',name);
     b.style.cssText='display:inline-flex;width:52px;padding:2px;justify-content:center';
     b.append(window.HMCall.jewel(n+10));
     b.onclick=()=>{select.value=String(79+n);tray.open=false;select.focus()};
    });
   }
   const send=element(box,'button',status?'Обновить статус':'Обновить сигнал');send.type='button';
   if(!status){
    element(box,'p','Быстрый сигнал всем друзьям');
    const quick=element(box,'div','');quick.className='meet-signs';
    for(const [index,id] of [1,2,83,44].entries()){
     const b=element(quick,'button','');b.type='button';
     const art=element(b,'span','');art.setAttribute('aria-hidden','true');
     art.style.backgroundPosition=(index%2*100)+'% '+(index>1?100:0)+'%';
     element(b,'span',phrases[id]);
     b.onclick=()=>{if(!send.disabled){select.value=String(id);send.click()}};
    }
   }
   send.onclick=async()=>{
    const value=Number(select.value);
    send.disabled=true;note.textContent='Сохраняем…';
    try{
     await api.social(kind,value);
     note.textContent=value?'Видно друзьям · '+(status?moods:phrases)[value]:status?'Статус сброшен':'Сигнал снят';
    }catch(e){note.textContent=e.message==='signal-wait'?'Между изменениями нужно подождать 10 секунд.':'Не удалось обновить. Попробуйте позже.'}
    finally{send.disabled=false}
   };
  }
  box.append(note);
 }
 window.HMBrotherhood={controls,describe};
})();
