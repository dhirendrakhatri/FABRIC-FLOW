async function derive(name,password) {
 const utf=new TextEncoder();
 const material=await crypto.subtle.importKey('raw',utf.encode(password),'PBKDF2',false,['deriveBits']);
 const salt=utf.encode(location.origin+'|fabric-flow-v1|'+name.trim().toLowerCase());
 const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},material,256);
 return Array.from(new Uint8Array(bits),x=>x.toString(16).padStart(2,'0')).join('');
}
