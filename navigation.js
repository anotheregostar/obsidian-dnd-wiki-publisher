// Progressive title filtering; nothing is fetched or indexed beyond visible navigation.
for(const nav of document.querySelectorAll('.reader-campaign-nav')){
 const groups=[...nav.querySelectorAll('.reader-nav-group')];
 if(!groups.length)continue;
 const box=document.createElement('div');box.className='reader-filter';
 const label=document.createElement('label');label.textContent='Find a page';
 const input=document.createElement('input');input.type='search';input.placeholder='Search titles…';input.setAttribute('aria-label','Find a page in this campaign');label.append(input);
 const output=document.createElement('output');output.setAttribute('aria-live','polite');box.append(label,output);
 const shortcuts=nav.querySelector('.reader-shortcuts');(shortcuts??nav.querySelector('.reader-nav-label')).after(box);
 let initial=null;
 input.addEventListener('input',()=>{
  const query=input.value.trim().toLocaleLowerCase();
  if(query&&!initial)initial=groups.map(g=>g.open);
  let count=0;
  groups.forEach((g,i)=>{
   let matches=0;
   for(const row of g.querySelectorAll('li')){
    const a=row.querySelector('a'),match=!query||!!a?.textContent.toLocaleLowerCase().includes(query);
    row.hidden=!match;if(match)matches++;
   }
   count+=matches;g.hidden=!!query&&!matches;if(query)g.open=!!matches;else if(initial)g.open=initial[i];
  });
  output.textContent=query?count+' matching pages':'';if(!query)initial=null;
 });
}