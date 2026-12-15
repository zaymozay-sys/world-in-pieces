const test=require('node:test'),assert=require('node:assert/strict'),mail=require('./mail.cjs');
const email='test@example.invalid',code='001234';
for(const [game,title] of [['hm','Хрупкий мир'],['psr','Первый среди равных']]){
 test(game,async()=>{
  let msg;
  await mail({sendMail:async m=>{msg=m;return {accepted:[email]}}})({game,email,code});
  assert.equal(msg.from.address,'noreply@wipgame.ru');
  assert.equal(msg.to.address,email);
  assert(!msg.subject.includes(code));
  for(const body of [msg.text,msg.html])assert(body.includes(title)&&body.includes(code)&&body.includes('10 минут'));
 });
}
test('invalid input and rejected delivery',async()=>{
 const deliver=mail({sendMail:async()=>({accepted:[]})});
 for(const patch of [{game:'wrong'},{code:'123'},{email:email+'\nbcc:abc'}])
   await assert.rejects(deliver({game:'hm',email,code,...patch}),/invalid_mail/);
 await assert.rejects(deliver({game:'hm',email,code}),/delivery/);
});
