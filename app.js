'use strict';
document.querySelector('#copy').addEventListener('click',async()=>{const status=document.querySelector('#status');try{await navigator.clipboard.writeText(document.querySelector('#task').value);status.textContent='Task copied. Paste it into the local engine.';}catch{status.textContent='Clipboard unavailable. Select and copy the task manually.';}});
