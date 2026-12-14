const form=document.querySelector('form');
const activation=new URLSearchParams(location.hash.slice(1)).get('activate');
const submit=form.querySelector('button');
if(activation){
 history.replaceState(null,'','/sign-in');
 document.querySelector('.subtitle').textContent='Activate your owner account. Enter your email and choose a new password.';
 form.elements.password.minLength=12;
 form.elements.password.autocomplete='new-password';
 form.elements.password.placeholder='At least 12 characters';
 form.querySelector('.fields').insertAdjacentHTML('beforeend','<label class="wide">Confirm password<input name="repeat" type="password" autocomplete="new-password" required></label>');
 submit.textContent='Activate and sign in';
}
form.onsubmit=async event=>{
 event.preventDefault();
 submit.disabled=true;
 try{
  const {username,password,repeat}=Object.fromEntries(new FormData(form));
  if(activation && repeat!==password)throw Error('Passwords do not match.');
  const r=await fetch('/api/sign-in',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password:await derive(username,password),activation})});
  if(!r.ok)throw Error((await r.json()).error);
  location.replace('/');
 }catch(e){const el=document.getElementById('signin-error');el.hidden=false;el.textContent=e.message}
 finally{submit.disabled=false}
};
