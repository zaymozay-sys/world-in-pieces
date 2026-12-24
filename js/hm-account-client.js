// Shared same-origin client for the wip_auth email OTP and cloud-save API.
(function(root,factory){
 'use strict';
 if(typeof module==='object'&&module.exports)module.exports=factory(root);
 else root.HMAccountClient=factory(root);
})(typeof globalThis!=='undefined'?globalThis:this,function(root){
 'use strict';
 function consentPayload(version,accepted){
  if(!version)return undefined;
  return accepted===true?{accepted:true,version}:null;
 }
 function mapError(err,{stage='request'}={}){
  const code=(err&&(err.code||err.message))||'network';
  if(code==='limit')return 'Слишком много попыток. Попробуйте немного позже.';
  if(code==='consent_required')return 'Подтвердите согласие на обработку данных.';
  if(code==='invalid_code'||(code==='invalid'&&stage==='verify'))return 'Код неверен или истёк. Проверьте письмо или запросите новый код.';
  if(code==='invalid'&&stage==='request')return 'Проверьте адрес электронной почты.';
  if(code==='delivery')return 'Не удалось отправить письмо. Попробуйте позже.';
  if(code==='unauthorized')return 'Сессия завершена. Войдите снова.';
  if(code==='unavailable'||code==='identity')return 'Сервис входа временно недоступен. Попробуйте позже.';
  if(code==='invalid_size'||code==='invalid_target')return 'Некорректные данные запроса.';
  if(code==='revision_conflict')return 'Сохранение на сервере уже изменилось. Список обновлён, подтвердите восстановление ещё раз.';
  if(code==='missing_revision')return 'Выбранное сохранение не найдено на сервере.';
  if(code==='invalid_revision')return 'Это сохранение нельзя восстановить: нужна более ранняя ревизия.';
  if(code==='account_changed')return 'Аккаунт изменился. Войдите снова.';
  if(code==='invalid_profile'||code==='invalid_key')return 'Сервер отклонил данные сохранения.';
  if(code==='battle_in_progress')return 'Бой ещё не завершён. Дождитесь конца боя и попробуйте снова.';
  return 'Нет соединения с сервером. Проверьте интернет и попробуйте ещё раз.';
 }
 function revisionNumber(value){
  if(!Number.isSafeInteger(value)||value<1){
   const error=Error('invalid_revision');
   error.code='invalid_revision';error.status=0;
   throw error;
  }
  return value;
 }
 function create(options){
  options=options||{};
  const base=typeof options.base==='string'&&options.base?options.base.replace(/\/$/,''):'/api/v1';
  const fetcher=options.fetcher||(typeof root.fetch==='function'?root.fetch.bind(root):null);
  if(typeof fetcher!=='function')throw Error('configuration');
  const defaultTimeout=Number.isFinite(options.timeout)?options.timeout:15000;
  function makeSignal(ms){
   return typeof AbortSignal!=='undefined'&&typeof AbortSignal.timeout==='function'?AbortSignal.timeout(ms):undefined;
  }
  async function call(action,opts){
   opts=opts||{};
   const init={method:opts.method||'GET',credentials:'same-origin',cache:'no-store'};
   const signal=makeSignal(opts.timeoutMs||defaultTimeout);
   if(signal)init.signal=signal;
   if(Object.prototype.hasOwnProperty.call(opts,'body')){
    init.headers={'Content-Type':'application/json'};
    init.body=JSON.stringify(opts.body);
   }
   let response;
   try{response=await fetcher(base+action,init);}
   catch{
    const error=Error('network');
    error.code='network';error.status=0;
    throw error;
   }
   let data=null;
   try{data=await response.json();}catch{}
   if(!response.ok||!data||typeof data!=='object'){
    const error=Error(data&&typeof data.error==='string'?data.error:'network');
    error.status=response.status;
    error.code=data&&typeof data.error==='string'?data.error:'network';
    if(data&&typeof data.consentVersion==='string')error.consentVersion=data.consentVersion;
    throw error;
   }
   return data;
  }
  return Object.freeze({
   status:()=>call('/status',{timeoutMs:8000}),
   request:email=>call('/request',{method:'POST',body:{email}}),
   verify:(challenge,code,consent)=>call('/verify',{method:'POST',body:{challenge,code,...(consent?{consent}:{})}}),
   save:()=>call('/save'),
   history:()=>call('/history'),
   version:revision=>call('/history/'+revisionNumber(revision)),
   devices:()=>call('/devices'),
   revoke:(account,target)=>call('/revoke',{method:'POST',body:{account,target}}),
   restore:(account,expected,source)=>{
    if(typeof account!=='string'||!account)throw Error('configuration');
    revisionNumber(expected);
    revisionNumber(source);
    if(source>=expected){
     const error=Error('invalid_revision');
     error.code='invalid_revision';error.status=0;
     throw error;
    }
    return call('/restore',{method:'POST',body:{account,expected,source}});
   },
   logout:()=>call('/logout',{method:'POST'})
  });
 }
 return Object.freeze({create,mapError,consentPayload});
});
