import { linkLabel } from './pc-labels.js';
import { CorePreview, coreHashes, dynamicFence } from './core-compat.js';
import { renderSummary } from '../renderers/summary.js';
import { isDmSummary, isPlayerJournal, summaryKind } from './summaries.js';
import { renderDmSummary } from '../renderers/dm-summary.js';
import { renderQuest,renderProjectedQuest } from '../renderers/quest.js';
import { renderEvent,renderProjectedEvent } from '../renderers/event.js';
import { bodyContracts, bodyType, structuralBody, coreBodyTail, coreAuthoredTail } from './templates.js';
import { linkTarget } from './chronology.js';
import { renderPlayerJournal } from '../renderers/player-journal.js';
import { renderChapterNative } from '../renderers/chapter-native.js';
import MarkdownIt from 'markdown-it';
import sanitizeHtml from 'sanitize-html';
import { array, ExportError, fail, record, type Audience, type ProjectedNote, type Diagnostic, type Metadata } from './model.js';
import { Resolver } from './links.js';
import { Assets, hash } from './assets.js';
import { renderPCTabsPreview } from '../ui/pc-tabs.js';
import type { VaultReader } from './model.js';
import { isCharacterNote,renderCharacter,renderLocation,type EntityPageContext } from '../renderers/entity-pages.js';
import { renderNpc } from '../renderers/npc.js';
import {renderProjectedItem} from '../renderers/item-native.js';
import {renderProjectedFaction} from '../renderers/faction-native.js';
import { renderCoreNpc } from '../renderers/npc-core.js';
export const NPC_BODY_HASH=bodyContracts.npc.hash;
export const escape=(s:unknown)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const anchor=(s:string)=>s.toLowerCase().trim().replace(/[^\p{L}\p{N}\s_-]/gu,'').replace(/\s+/g,'-');
const neutral='<span class="unavailable">[Unavailable]</span>';
const ambiguous='<span class="unavailable">[Ambiguous link - review]</span>';
export class Renderer {
  constructor(readonly audience:Audience,readonly resolver:Resolver,readonly assets:Assets,readonly diagnostics:Diagnostic[],readonly templates:ReadonlyMap<string,string>|undefined,readonly core?:CorePreview,readonly pcTabsVault?:VaultReader) {}
  async page(note:ProjectedNote,stack:string[]=[]):Promise<string> {
    if(stack.includes(note.path)||stack.length>12)fail('CYCLIC_TRANSCLUSION');
    const next=[...stack,note.path];
    if(summaryKind(note)){
      const content=await renderSummary(note,body=>this.markdown(body,note,next,true),code=>this.diagnostics.push({code,severity:'warning'}),this.audience==='dm'&&!!this.core);
      return this.audience==='dm'&&/^(?:\s*>\s*)*\s*```session-/im.test(note.body)?'<p><strong>Local Campaign Core compatibility preview; not yet parity-certified.</strong></p>'+content:content;
    }
    if(isDmSummary(note)){
      if(this.audience!=='dm'||!this.core)fail('CORE_PLAYER_REVIEW_REQUIRED');
      this.diagnostics.push({code:'CORE_DM_SUMMARY_PREVIEW_NOT_PARITY_CERTIFIED',severity:'warning'});
      return renderDmSummary(note,this.entityContext(note,next),body=>this.markdown(body,note,next,true,true));
    }
    if(isPlayerJournal(note)){
      if(this.audience!=='dm'||!this.core)fail('CORE_PLAYER_REVIEW_REQUIRED');
      this.diagnostics.push({code:'CORE_JOURNAL_PREVIEW_NOT_PARITY_CERTIFIED',severity:'warning'});
      return renderPlayerJournal(note,this.entityContext(note,next),body=>this.markdown(body,note,next,true,true));
    }
    if(isCharacterNote(note)){
      if(this.audience!=='dm'||!this.core)fail('CORE_PLAYER_REVIEW_REQUIRED');
      if(note.data.template!=null&&note.data.template!==''&&!(this.pcTabsVault&&note.data.template==='playertemplate'))fail('UNKNOWN_CHARACTER_TEMPLATE');
      this.diagnostics.push({code:'CORE_CHARACTER_PREVIEW_NOT_PARITY_CERTIFIED',severity:'warning'});
      const context=this.entityContext(note,next);
      if(this.pcTabsVault)return renderPCTabsPreview(note,context,this.core,this.pcTabsVault,this);
        return await renderCharacter(note,context)+await this.core.profileHistory(note,'character',context.value);
    }
    const type=bodyType(note);
    if(type) {
      if(['item','faction','chapter'].includes(type)&&(this.audience!=='dm'||!this.core))fail('CORE_PLAYER_REVIEW_REQUIRED');
      const contract=bodyContracts[type];
      if(note.data.template!==undefined&&String(note.data.template).toLowerCase()!==contract.template)fail('UNKNOWN_'+type.toUpperCase()+'_TEMPLATE');
      const tail=coreBodyTail(note);
      const recognizedCoreTail=this.audience==='dm'&&tail!==undefined&&!!this.templates?.get(contract.body)&&coreHashes[type].includes(hash(this.templates.get(contract.body)!.replace(/\r\n/g,'\n')));
      if(!structuralBody(note)&&!recognizedCoreTail) {
        if(type==='chapter')fail('UNSUPPORTED_CHAPTER_BODY');
        if(type==='location')fail('UNSUPPORTED_LOCATION_BODY');
        if(type==='item')fail('UNSUPPORTED_ITEM_BODY');
        if(type==='faction')fail('UNSUPPORTED_FACTION_BODY');
        if(type==='npc')fail('UNSUPPORTED_NPC_BODY');
        this.diagnostics.push({code:'LEGACY_'+type.toUpperCase()+'_BODY',severity:'warning'});
        return this.markdown(note.body,note,next);
      }
      const template=this.templates?.get(contract.body);
      if(template===undefined)fail('MISSING_'+type.toUpperCase()+'_BODY');
      const templateHash=hash(template.replace(/\r\n/g,'\n'));
      const coreBody=coreHashes[type].includes(templateHash);
      if(templateHash!==contract.hash&&!coreBody)fail('TEMPLATE_CHANGED');
      if(coreBody&&(this.audience!=='dm'||!this.core))fail('CORE_PLAYER_REVIEW_REQUIRED');
      if(coreBody)this.diagnostics.push({code:'CORE_BODY_PREVIEW_NOT_PARITY_CERTIFIED',severity:'warning'});
      if(type==='chapter'){
        if(!coreBody||this.audience!=='dm'||!this.core)fail('CORE_PLAYER_REVIEW_REQUIRED');
        const remainder=(tail??'').replace(/<!--[\s\S]*?-->/g,'').trim();
        if(remainder)fail('UNSUPPORTED_CHAPTER_BODY');
        return renderChapterNative(note,this.entityContext(note,next),this.core.owners);
      }
      if(type==='faction'){
        if(!coreBody||this.audience!=='dm'||!this.core)fail('CORE_PLAYER_REVIEW_REQUIRED');
        const context=this.entityContext(note,next);
        return renderProjectedFaction(note,tail??'',context,await this.core.factionHistory(note,context.notes,context.value,true),this.core.owners.values());
      }
      if(type==='item'){
        if(!coreBody||this.audience!=='dm'||!this.core)fail('CORE_PLAYER_REVIEW_REQUIRED');
        const context=this.entityContext(note,next);
        return renderProjectedItem(note,tail??'',context,await this.core.itemHistory(note,context.value,true),[...this.core.owners.values(),...this.core.historicalOwners.values()]);
      }
      if(type==='location'){
        if(!coreBody||this.audience!=='dm'||!this.core)fail('CORE_PLAYER_REVIEW_REQUIRED');
        const context=this.entityContext(note,next);
        return await renderLocation(note,tail??'',context,await this.core.locationHistory(note,context));
      }
      if(type==='npc'&&coreBody){
        const context=this.entityContext(note,next);
        return renderCoreNpc(note,coreAuthoredTail(tail),context,this.core!.npcModel(note,context.notes));
      }
      const context={
        value:(v:unknown)=>this.value(v,note,next,coreBody),image:(v:unknown)=>this.image(v,note),nativeInfobox:coreBody&&this.audience==='dm',
        notes:[...this.resolver.visible.values()],
        dateLink:(target:ProjectedNote,label:string)=>'<a href="'+target.slug+'.html">'+escape(this.audience==='dm'?linkLabel(target,this.audience,label):label)+'</a>',
        diagnostic:(code:string)=>this.diagnostics.push({code,severity:'warning'}),
      };
      let content:string;
      if(type==='npc')content=await renderNpc(note,context);
      else if(type==='quest'){
        const questContext={...context,participant:async(reference:string)=>this.participant(reference,note,coreBody),resolveNote:(reference:unknown)=>{const target=linkTarget(record(reference)?reference.path:reference);if(!target)fail('INVALID_QUEST_SESSION_REFERENCE');if(target.includes('#'))fail('ANCHOR_REFERENCE_UNSUPPORTED');return this.resolver.find(target,note.path);}};
        content=coreBody?await renderProjectedQuest(note,questContext,[...this.core!.owners.values(),...this.core!.historicalOwners.values()]):await renderQuest(note,questContext);
      }else{
        const eventContext={...context,legacyDateMaps:coreBody,participant:async(reference:string)=>this.participant(reference,note,coreBody)};
        content=coreBody?await renderProjectedEvent(note,eventContext,[...this.core!.owners.values(),...this.core!.historicalOwners.values()]):await renderEvent(note,eventContext);
      }
      // Structured entity reading view omits supplemental authored tails.
      return content;
    }
    return this.markdown(note.body,note,next);
  }
  private entityContext(note:ProjectedNote,stack:string[]):EntityPageContext{
    return {value:v=>this.value(v,note,stack,true),image:v=>this.image(v,note),markdown:v=>this.markdown(v,note,stack,false,true),nativeInfobox:this.audience==='dm'&&!!this.core,
      notes:[...this.resolver.visible.values()],resolve:r=>this.findMarkdownLink(r,note,true).found,
      dateLink:(target,label)=>'<a href="'+target.slug+'.html">'+escape(this.audience==='dm'?linkLabel(target,this.audience,label):label)+'</a>',
      diagnostic:code=>this.diagnostics.push({code,severity:'warning'})};
  }
  participant(reference:string,note:ProjectedNote,profilePreview=false):string|undefined {
    const [target,fragment]=linkTarget(reference).split('#');
    if(!target)fail('INVALID_EVENT_PARTICIPANT');
    const {found,placeholder}=this.findMarkdownLink(target,note,profilePreview);
    if(!found)return this.audience==='players'?undefined:placeholder;
    if(fragment)fail('ANCHOR_REFERENCE_UNSUPPORTED');
    const alias=reference.trim().replace(/^\[\[/,'').replace(/\]\]$/,'').split('|')[1];
    return '<a href="'+found.slug+'.html">'+escape(linkLabel(found,this.audience,alias))+'</a>';
  }
  async image(value:unknown,note:ProjectedNote):Promise<string> {
    const url=await this.assets.image(value,note);
    return url?'<img src="'+url+'" alt="Campaign illustration" loading="lazy">':'';
  }
  async value(value:unknown,note:ProjectedNote,stack:string[],profilePreview=false):Promise<string> {
    if(value==null)return '';
    if(Array.isArray(value))return '<ul>'+(await Promise.all(value.map(async v=>'<li>'+await this.value(v,note,stack,profilePreview)+'</li>'))).join('')+'</ul>';
    if(record(value)) {
      if(typeof value.label==='string'&&Object.hasOwn(value,'text'))return '<strong>'+await this.markdown(value.label,note,stack,false,profilePreview)+'</strong> '+await this.value(value.text,note,stack,profilePreview);
      return '<dl>'+(await Promise.all(Object.entries(value).map(async([k,v])=>'<dt>'+await this.markdown(k,note,stack,false,profilePreview)+'</dt><dd>'+await this.value(v,note,stack,profilePreview)+'</dd>'))).join('')+'</dl>';
    }
    return this.markdown(String(value),note,stack,false,profilePreview);
  }
  private findMarkdownLink(target:string,note:ProjectedNote,profilePreview=false):{found:ProjectedNote|undefined;placeholder:string}{
    try{return {found:this.resolver.find(target,note.path,profilePreview&&this.audience==='dm'&&['npc','quest','event'].includes(String(note.data.type).toLowerCase())),placeholder:neutral};}
    catch(e){
      // A private profile can show known prose around a withheld ambiguous link.
      // Never guess, never relax strict/public rendering.
      if(profilePreview&&this.audience==='dm'&&e instanceof ExportError&&e.code==='AMBIGUOUS_LINK'){
        this.diagnostics.push({code:'PROFILE_AMBIGUOUS_LINK_WITHHELD',severity:'warning'});
        return {found:undefined,placeholder:ambiguous};
      }
      throw e;
    }
  }
  async markdown(source:string,note:ProjectedNote,stack:string[],allowCoreBlocks=false,profilePreview=false):Promise<string> {
    if(/<%|\b(?:INPUT|VIEW)\[/.test(source))fail('UNSUPPORTED_DYNAMIC_CONTENT');
    const md=new MarkdownIt({html:false,linkify:false,typographer:false});
    // Obsidian authors sometimes put a literal HTML line break in a Markdown
    // quotation. Interpret only this attribute-free token; arbitrary HTML
    // stays disabled, escaped and sanitized, including breaks with attributes.
    md.inline.ruler.before('html_inline','safe-note-line-break',(state,silent)=>{
      const match=/^<br\s*\/?>/i.exec(state.src.slice(state.pos));
      if(!match)return false;
      if(!silent)state.push('hardbreak','br',0);
      state.pos+=match[0].length;return true;
    });
    md.inline.ruler.before('link','wiki',(state,silent)=>{
      const m=state.src.slice(state.pos).match(/^(!?)\[\[([^\]\n]+)\]\]/);
      if(!m)return false;
      if(!silent){const t=state.push('wiki','',0);t.content=m[2];t.meta={embed:!!m[1]};}
      state.pos+=m[0].length;return true;
    });
    const tokens=md.parse(source.replace(/%%[\s\S]*?%%/g,''),{});
    // Convert a marker-only Obsidian callout paragraph into safe semantic markup.
    // Only the DM preview uses this transformation; prose and nested records remain.
    if(this.audience==='dm'&&allowCoreBlocks){
      const quoteStack:boolean[]=[];
      for(let i=0;i<tokens.length;i++){
        const t=tokens[i];
        if(t.type==='blockquote_open'){
          const p=tokens[i+1],line=tokens[i+2],end=tokens[i+3];
          const marker=p?.type==='paragraph_open'&&line?.type==='inline'&&end?.type==='paragraph_close'&&/^\[!([a-z0-9-]+)\][+-]?\s*$/i.exec(line.content.trim());
          const convert=!!marker;
          quoteStack.push(convert);
          if(convert){t.tag='section';t.attrSet('class','callout wiki-callout');t.attrSet('data-callout',marker[1].toLowerCase());p.hidden=true;line.children=[];line.content='';end.hidden=true;}
        }else if(t.type==='blockquote_close'&&quoteStack.pop())t.tag='section';
      }
    }
    type Tokens=ReturnType<typeof md.parse>;
    const process=async(items:Tokens):Promise<void>=>{
      for(let i=0;i<items.length;i++) {
        const t=items[i];
        if(t.children)await process(t.children);
        if(t.type==='fence'&&dynamicFence(t.info.trim())){
          if(this.audience!=='dm'||!this.core)fail('CORE_PLAYER_REVIEW_REQUIRED');
          if(!allowCoreBlocks){this.diagnostics.push({code:'CORE_DYNAMIC_BLOCK_UNSUPPORTED',severity:'warning'});t.type='html_block';t.content='<p>Unsupported nested Campaign Core block; omitted from this local preview.</p>';continue;}
          t.type='html_block';t.content=await this.core.block(t.info.trim().toLowerCase(),t.content,note,v=>this.value(v,note,stack,profilePreview));continue;
        }
        if(t.type==='fence'&&/^(dataview|dataviewjs|meta-bind|meta-bind-embed|meta-bind-js-view|js-engine|image-carousel|portrait-carousel|npc-portrait-carousel|leaflet|mermaid|statblock)/i.test(t.info.trim()))fail('UNSUPPORTED_CODE_BLOCK');

        if(t.type==='code_inline'&&/^(?:=|\$=)/.test(t.content.trim())) {
          const expr=t.content.trim();
          const lookup=expr.match(/^=\s*this\.([a-zA-Z_][a-zA-Z0-9_]*)$/);
          const join=expr.match(/^=\s*join\(this\.([a-zA-Z_][a-zA-Z0-9_]*),\s*["']<br>\s*["']\)$/);
          if(!lookup&&!join)fail('UNSUPPORTED_INLINE_EXPRESSION');
          const key=(lookup??join)![1];if(!Object.hasOwn(note.data,key))this.diagnostics.push({code:'UNAVAILABLE_PROPERTY',severity:'warning'});t.type='html_inline';t.content=await this.value(note.data[key],note,stack);
        } else if(t.type==='code_inline'&&['image-carousel','portrait-carousel','npc-portrait-carousel'].includes(t.content))fail('UNSUPPORTED_CODE_BLOCK');
        if(t.type==='wiki') {
          const [raw,label]=t.content.split('|');const [target,fragment]=raw.split('#');
          if(t.meta?.embed&&/\.(png|jpe?g|webp|svg|pdf)$/i.test(target)){t.type='html_inline';t.content=await this.image(target,note);continue;}
          const {found,placeholder}=this.findMarkdownLink(target,note,profilePreview);
          t.type='html_inline';
          if(!found){t.content=placeholder;continue;}
          if(fragment)fail('ANCHOR_REFERENCE_UNSUPPORTED');
          if(t.meta?.embed)t.content='<section class="transclusion">'+await this.page(found,stack)+'</section>';
          else t.content='<a href="'+found.slug+'.html">'+escape(linkLabel(found,this.audience,label))+'</a>';
        } else if(t.type==='image') {
          const src=String(t.attrGet('src')??'');
          t.type='html_inline';t.content=await this.image(decode(src),note);t.children=null;
        } else if(t.type==='link_open') {
          const href=String(t.attrGet('href')??'');let end=i+1,depth=1;
          while(end<items.length){if(items[end].type==='link_open')depth++;if(items[end].type==='link_close')depth--;if(!depth)break;end++;}
          let found:ProjectedNote|undefined;let placeholder=neutral;
          if(!/^[a-z][a-z0-9+.-]*:/i.test(href)&&!href.startsWith('//')) {
            const [target,fragment]=decode(href).split('#');({found,placeholder}=this.findMarkdownLink(target,note,profilePreview));
            if(found&&fragment)fail('ANCHOR_REFERENCE_UNSUPPORTED');
          }
          t.type='html_inline';t.tag='';t.nesting=0;
          t.content=found?'<a href="'+found.slug+'.html">'+escape(linkLabel(found,this.audience))+'</a>':placeholder;
          for(let j=i+1;j<=end&&j<items.length;j++){items[j].type='html_inline';items[j].content='';items[j].children=null;items[j].tag='';items[j].nesting=0;}
        }
      }
    };
    await process(tokens);
    return sanitizeHtml(md.renderer.render(tokens,md.options,{}),{allowedTags:[...sanitizeHtml.defaults.allowedTags,'img','section','figure','figcaption','aside','header','button','output','details','summary'],allowedAttributes:{a:['href'],blockquote:['class'],img:['src','alt','loading'],span:['class'],section:['class','data-callout','aria-roledescription','aria-label','tabindex'],div:['class','hidden','aria-label','data-ci-panel','data-session-widget'],figure:['class','hidden','role','aria-roledescription','aria-label'],aside:['class','aria-label'],header:['class'],details:['class','open','hidden','data-session-kind','data-session-scene'],summary:['class'],button:['type','class','data-carousel-prev','data-carousel-next','data-carousel-expand','data-carousel-index','data-ci-tab','data-session-filter','data-session-expand','data-session-collapse','data-session-jump','data-session-more','aria-expanded','aria-label','aria-pressed'],output:['class','aria-live','aria-atomic'],h1:['id'],h2:['id'],h3:['id'],h4:['id'],h5:['id'],h6:['id']},allowedSchemes:[],allowProtocolRelative:false});
  }
}
function decode(s:string){try{return decodeURIComponent(s);}catch{fail('INVALID_LINK_ENCODING');}}
