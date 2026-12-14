function restoreDialog(){
 openDialog('Restore online backup',form('<label class="wide">Fabric Flow online backup<input type="file" accept=".json" name="backup" required></label><p class="wide hint">Choose a JSON file from Download backup on this site. Windows SQLite files are separate.</p>','Preview backup'));
 bindForm(async({backup},node)=>{
  const payload=JSON.parse(await backup.text());
  const info=await api('restore-preview',{payload});
  if(!node.isConnected||!dialog.open)return;
  openDialog('Replace current ledger?',form('<div class="wide"><strong>'+escape(backup.name)+'</strong><p>'+info.workers+' workers, '+info.accounts+' qualities, '+info.entries+' transactions, '+info.bills+' bills.</p><p>This replaces the online ledger and activity log. Current sign-ins stay unchanged. Save a <a href="/backup" download>backup of the current ledger</a> before continuing.</p></div>','Replace and restore'));
  bindForm(async()=>{await api('restore',{payload,revision:info.revision});location.replace('/')});
 });
}
