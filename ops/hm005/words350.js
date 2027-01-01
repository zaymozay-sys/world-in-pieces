window.HMWords=(()=>{
 const categories=['Встреча','Дорога','Друзья','Арена','После боя','Поздравления','Благодарность','Планы','Помощь','Ответы','Отдых','Прощание'];
 const lines=[
 'Приветствую тебя, путник!|Привет!|Рад встрече!|Доброго утра!|Добрый вечер!|Здравия, рыцарь!|Мир вашему дому!|Давно не виделись!|Добро пожаловать!|Как дела?',
 'Идём вместе?|Подожди меня здесь.|Я скоро вернусь.|Встретимся у Арены?|Встретимся у Маяка?|Я у кузницы.|Иду в лавку.|Пора домой.|Следуй за мной!|Я уже в пути.',
 'Давай дружить!|Пришли заявку.|Загляни в друзья.|Рад тебя видеть!|Покажешь свой герб?|Красивый образ!|Отличное снаряжение!|Какой у тебя план?|Прогуляемся?|До встречи в деревне!',
 'Сыграем на Арене?|Хочешь реванш?|Жду вызова.|Дружеский бой?|Удачи в бою!|Я в очереди.|Дай минуту на сборы.|Начинаем?|Честного боя!|Увидимся на ристалище!',
 'Хороший был бой!|Сильный соперник!|Ещё один бой?|Вот это финал!|Красивый ход!|Почти получилось!|Ничего, в другой раз.|Не сдавайся!|Спасибо за игру!|Смотрю повтор.',
 'С новым уровнем!|С победой!|С новой лигой!|С рекордом!|С обновкой!|С праздником!|С Новым годом!|Так держать!|Ты заслужил это!|Браво!',
 'Спасибо!|Благодарю за помощь!|От души!|Спасибо за приглашение!|Спасибо за совет!|Ты меня выручил!|Спасибо за встречу!|Спасибо за ожидание!|Очень приятно!|Моё почтение!',
 'Я на разведку.|Пора чинить вещи.|Собираю материалы.|Изучаю магию.|Выполняю задание.|Хочу сыграть позже.|Через пять минут?|Давай вечером.|Давай завтра.|Ещё немного иду по карте.',
 'Поможешь освоиться?|Где Арена?|Покажешь дорогу?|Я заблудился.|Я здесь впервые.|Нужна помощь?|Проверь карту.|Загляни в инвентарь.|Проверь приглашения.|Посмотри журнал боя.',
 'Да!|Нет, спасибо.|Конечно!|Чуть позже.|Договорились!|Я готов!|Секунду!|Всё хорошо.|Не понял.|Попробуем снова?',
 'Отдыхаю у костра.|Отойду на минуту.|Сейчас занят.|Связь пропадает.|Вернулся!|Играю с телефона.|Нужен перерыв.|Пока наблюдаю.|Жду друга.|Не могу сейчас.',
 'До встречи!|Пока!|Спокойной ночи!|Удачи в пути!|Береги себя!|До завтра!|Пора уходить.|Увидимся позже!|Попутного ветра!|Пусть хранит тебя Маяк!'
 ].flatMap(s=>s.split('|'));
 function mount(panel,add,button){
  const box=add(panel,'details');
  box.className='hm350-say';
  const title=add(box,'summary','Слова героев');
  const badge=document.createElement('span');
  badge.className='meet-icon';badge.setAttribute('aria-hidden','true');title.prepend(badge);
  const note=add(box,'p','Всем, кто видит вас на карте · 12 секунд');
  note.setAttribute('role','status');
  const select=add(box,'select');
  select.setAttribute('aria-label','Раздел фраз');
  select.style.cssText='width:100%;min-height:44px;background:#23180e;color:#ffdf97;font-size:16px';
  for(const name of [...categories,'Избранное','Недавние'])add(select,'option',name);
  const grid=add(box,'div');
  function read(key){
   try{return JSON.parse(localStorage.getItem('hm350-'+key)).filter(i=>Number.isInteger(i)&&lines[i])}catch{return []}
  }
  function save(key,value){try{localStorage.setItem('hm350-'+key,JSON.stringify(value))}catch{}}
  let pending=false;
  function draw(){
   grid.replaceChildren();
   const c=select.selectedIndex,fav=read('stars');
   const slot=[3,5,6,0,8,7,9,11,2,4,14,10,15,13][c];
   badge.style.background="url('/online/relics350.webp') "+(slot%4*100/3)+'% '+(Math.floor(slot/4)*100/3)+'% / 400% 400% no-repeat';
   const list=c===12?fav:c===13?read('recent'):Array.from({length:10},(_,i)=>10*c+i);
   if(!list.length)add(grid,'p','Пока пусто');
   for(const i of list){
    const row=add(grid,'div');
    row.style.cssText='display:grid;grid-template-columns:minmax(0,1fr) 46px;gap:4px;margin:4px 0';
    const send=button(row,lines[i],async()=>{
     if(pending)return;
     pending=true;
     try{
      await HMNetworkLobby.create().social('say',i+1);
      note.textContent='Вы · '+lines[i];
      save('recent',[i,...read('recent').filter(n=>n!==i)].slice(0,10));
      if(c===13)draw();
     }catch{note.textContent='Не отправлено. Проверьте связь и подождите 12 секунд.'}
     finally{pending=false}
    });
    const star=button(row,fav.includes(i)?'★':'☆',()=>{
     save('stars',fav.includes(i)?fav.filter(n=>n!==i):[i,...fav]);draw();
    });
    star.setAttribute('aria-label','Избранное · '+lines[i]);
    star.setAttribute('aria-pressed',String(fav.includes(i)));
    for(const b of [send,star])b.style.cssText='min-height:46px;min-width:0;width:100%;white-space:normal;padding:4px';
   }
  }
  select.onchange=draw;draw();
 }
 return {lines,mount};
})();
