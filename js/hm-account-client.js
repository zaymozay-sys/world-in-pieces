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
  return 'Нет соединения с сервером. Проверьте интернет и попробуйте ещё раз.';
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
   devices:()=>call('/devices'),
   revoke:(account,target)=>call('/revoke',{method:'POST',body:{account,target}}),
   logout:()=>call('/logout',{method:'POST'})
  });
 }
 return Object.freeze({create,mapError,consentPayload});
});
