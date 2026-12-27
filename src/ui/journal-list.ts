/** Keep the recent journals visible and preserve the older rows in a native disclosure. */
export const RECENT_JOURNALS = 5;
const list=(rows:readonly string[])=>'<div class="session-entry-list">'+rows.join('')+'</div>';
export function journalListHtml(rows:readonly string[],table=false):string {
 const wrap=(r:readonly string[])=>table?'<table class="journal-table"><thead><tr><th>Session date</th><th>Summary</th></tr></thead><tbody>'+r.join('')+'</tbody></table>':list(r);
 if(!rows.length)return '';
 const recent=wrap(rows.slice(0,RECENT_JOURNALS)),older=rows.slice(RECENT_JOURNALS);
 if(!older.length)return recent;
 return recent+'<details class="journal-more"><summary><span class="journal-more-show">Show more ('+older.length+' older '+(older.length===1?'journal':'journals')+')</span><span class="journal-more-hide">Show fewer</span></summary>'+wrap(older)+'</details>';
}
export const journalListCss=`
.journal-more{border:1px solid var(--wiki-line);border-radius:8px;background:var(--wiki-panel2);margin:0 0 20px;overflow:hidden}.journal-more>summary{cursor:pointer;font-weight:650;color:var(--wiki-accent);padding:11px 12px;min-height:44px;line-height:1.4}.journal-more>summary:focus-visible{outline:2px solid var(--wiki-accent);outline-offset:-3px}.journal-more[open]>summary .journal-more-show,.journal-more:not([open])>summary .journal-more-hide{display:none}.journal-more>.session-entry-list{margin:0 10px 10px}
`;
