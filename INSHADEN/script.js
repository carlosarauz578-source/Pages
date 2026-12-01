const toggle=document.querySelector('.menu-toggle');const nav=document.querySelector('.nav');toggle?.addEventListener('click',()=>{const open=nav.classList.toggle('open');toggle.setAttribute('aria-expanded',String(open));toggle.setAttribute('aria-label',open?'Close navigation':'Open navigation')});nav?.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>{nav.classList.remove('open');toggle?.setAttribute('aria-expanded','false')}));
const finder=document.getElementById('finder-submit');finder?.addEventListener('click',()=>{const room=document.getElementById('finder-room').value,goal=document.getElementById('finder-goal').value,title=document.getElementById('finder-title'),copy=document.getElementById('finder-copy'),link=document.getElementById('finder-link');let r;if(goal==='dark')r={name:'INSHADEN Total Blackout',text:'A motorized cellular shade with blackout fabric. The retailer currently marks the listing unavailable; verify restock before planning a purchase.',href:'products/linen-look-blackout-curtains.html'};else if(goal==='convenience')r={name:'INSHADEN DualLight Cellular',text:'A two-layer motorized cellular shade combining light-filtering and blackout panels. The retailer currently marks the listing unavailable; verify stock first.',href:'products/motorized-roman-shade.html'};else r={name:'INSHADEN Signature Drapery',text:'A French linen-blend custom drapery selection with a tailored, natural look. Check color variants and custom configuration on the retailer page.',href:'products/soft-fold-roman-shade.html'};const rn={living:'living room',bedroom:'bedroom',kitchen:'kitchen',office:'home office'}[room];title.textContent=r.name;copy.textContent=r.text+' Suggested space: '+rn+'.';link.href=r.href;});


/* Original archive feature: interactive cellular shade color preview */
document.querySelectorAll('.swatch-controls button').forEach(function(button){
 button.addEventListener('click',function(){
  document.querySelectorAll('.swatch-controls button').forEach(function(item){item.setAttribute('aria-pressed','false')});
  button.setAttribute('aria-pressed','true');
  var shade=button.getAttribute('data-shade');
  var sample=document.getElementById('shade-sample');
  if(sample) sample.style.setProperty('--shade-color',shade);
  var names={'#e8dfcf':'Natural linen','#c9bba5':'Warm sand','#aaa69b':'Soft stone','#77766f':'Warm grey','#b9c1b4':'Sage','#f1eee6':'Ivory'};
  var label=document.getElementById('shade-color-name');
  if(label) label.textContent=names[shade]||'Selected shade';
 });
});
